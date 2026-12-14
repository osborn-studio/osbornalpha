import {mayServe,type ViewerLevel} from '../sources/audience';
import {ALL_SERIES,seriesById} from './series-registry';
import type {AnySeriesDef} from './display-catalog';

export function seriesAllowed(id:string,viewer:ViewerLevel):boolean{
 const seen=new Set<string>();
 let def=seriesById(id);
 while(def){
  if(seen.has(def.id)||!mayServe(def.source?.adapter??'','macro_series',viewer))return false;
  seen.add(def.id);
  const parent=def.aliasOf??def.derive?.from;
  if(!parent)return true;
  def=seriesById(parent);
 }
 return false;
}

export function restrictedSeries({id,name,source}:AnySeriesDef){
 return {id,name,publisher:source?.publisher??null,restricted:true};
}
export function analysisAllowed(spec:{indicator_id?:string;asset_id?:string}|null,viewer:ViewerLevel){
 return seriesAllowed(spec?.indicator_id??'',viewer)&&seriesAllowed(spec?.asset_id??'',viewer);
}
export function requiresStrategyAdmin(){
 return ALL_SERIES.some(d=>d.status==='active'&&!seriesAllowed(d.id,'signed_in'));
}
export function restrictedInputs(viewer:ViewerLevel,region?:string){
 if(viewer==='admin')return [];
 return ALL_SERIES.filter(d=>(!region||region===d.region)&&d.status==='active'&&!seriesAllowed(d.id,viewer));
}
