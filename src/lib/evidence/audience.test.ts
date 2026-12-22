import {expect,it} from 'vitest';
import {memoryTableClient} from '@/lib/db/memory-table-client';
import {evidenceAllowed} from './audience';
import type {EvidenceRef} from './ref';

const ref=(kind:EvidenceRef['kind'],id='a'):EvidenceRef=>({kind,id,v:1,as_of:'2026-01-01T00:00:00Z'});
it('checks observation lineage, receipt and batch together',async()=>{
 const db=memoryTableClient();
 await db.insert('macro_observations',{observation_id:'a',series_id:'US_UNRATE',batch_id:'b',derived_from:['c']});
 await db.insert('macro_observations',{observation_id:'c',series_id:'US_UNRATE',batch_id:'d',retrieval_id:'r'});
 await db.insert('macro_retrievals',{retrieval_id:'r',sha256:'x'});
 await db.insert('macro_evidence_objects',{sha256:'x',adapter:'fred'});
 await db.insert('ingest_batches',{batch_id:'b',status:'partial'});
 await db.insert('ingest_batches',{batch_id:'d',status:'success'});
 const r=ref('macro_observation');
 expect(await evidenceAllowed(db,r,'signed_in')).toBe(false);
 expect(await evidenceAllowed(db,r,'admin')).toBe(true);
 await db.update('ingest_batches',{batch_id:'d'},{status:'running'});
 expect(await evidenceAllowed(db,r,'admin')).toBe(false);
});
it('applies the same audience to citations and classifications',async()=>{
 const db=memoryTableClient(),run='10000000-0000-4000-8000-000000000001';
 await db.insert('document_citations',{citation_id:'a',document_id:'d',visibility:'public'});
 await db.insert('disclosure_documents',{document_id:'d',permission:'public',source:'cninfo'});
 await db.insert('industry_metric_runs',{run_id:run,scheme:'sw2021',version:'2021'});
 for(const r of [ref('document_citation'),ref('industry_metric',run+':A:metric:2025-01-01:2025-12-31')]){
  expect(await evidenceAllowed(db,r,'signed_in')).toBe(false);
  expect(await evidenceAllowed(db,r,'admin')).toBe(true);
 }
});
