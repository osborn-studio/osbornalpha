import type {TableClient} from '@/lib/db/table-client';
import {datasetAllowed} from '@/lib/industry/audience';
import {isDatasetKey,storedSchemeReadKey} from '@/lib/industry/licenses';
import {seriesAllowed} from '@/lib/macro/audience';
import {mayServe,type ViewerLevel} from '@/lib/sources/audience';
import {parseIndustryId,type EvidenceRef} from './ref';

type Reader=Pick<TableClient,'select'>;

export async function observationAllowed(db:Reader,id:string,viewer:ViewerLevel,depth=0):Promise<boolean>{
 if(depth>8)return false;
 const [row]=await db.select('macro_observations',{observation_id:id});
 if(!row||!seriesAllowed(String(row.series_id),viewer))return false;
 const [batch]=await db.select('ingest_batches',{batch_id:String(row.batch_id)});
 if(batch?.status!=='success'&&batch?.status!=='partial')return false;
 if(row.retrieval_id){
  const [receipt]=await db.select('macro_retrievals',{retrieval_id:String(row.retrieval_id)});
  if(!receipt)return false;
  const [object]=await db.select('macro_evidence_objects',{sha256:String(receipt.sha256)});
  if(!object||!mayServe(String(object.adapter),'macro_series',viewer))return false;
 }else if(!Array.isArray(row.derived_from)||!row.derived_from.length)return false;
 if(Array.isArray(row.derived_from)){
  for(const parent of row.derived_from)if(!await observationAllowed(db,parent,viewer,depth+1))return false;
 }
 return true;
}

export async function evidenceAllowed(db:Reader,ref:EvidenceRef,viewer:ViewerLevel):Promise<boolean>{
 switch(ref.kind){
  case 'macro_observation':return observationAllowed(db,ref.id,viewer,0);
  case 'industry_metric':{
   const key=parseIndustryId(ref.id);
   if(!key)return false;
   const [run]=await db.select('industry_metric_runs',{run_id:key.run_id});
   if(!run||(run.scheme!=='sw2021'&&run.scheme!=='sic'))return false;
   const dataset=storedSchemeReadKey(run.scheme,String(run.version));
   return isDatasetKey(dataset)&&datasetAllowed(dataset,viewer);
  }
  case 'document_citation':{
   const [citation]=await db.select('document_citations',{citation_id:ref.id});
   if(citation?.visibility!=='public')return false;
   const [doc]=await db.select('disclosure_documents',{document_id:String(citation.document_id)});
   return doc?.permission==='public'&&mayServe(String(doc.source),'documents',viewer);
  }
  // These kinds keep their own resolver-specific publication checks.
  case 'financial_fact':case 'judgment':case 'broker_report_meta':return true;
  default:return false;
 }
}
