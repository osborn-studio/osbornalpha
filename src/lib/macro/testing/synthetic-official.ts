// Transport double for the orchestration tests. Use compact CSV samples for
// every publisher. Actual wire formats are tested in official.test.ts.
import {fetchFredCsv} from '../providers/fred';
import {parseFredCsv} from '../parsers/fred-csv';
import {catalogById} from '../catalog';
import type {MacroDeps} from '../deps';
import type {AnySeriesDef} from '../display-catalog';

export const codeOf=(d:AnySeriesDef)=>catalogById(d.id)?.source?.seriesKey??d.id.slice(3,-2);
export function officialFetcher(deps:MacroDeps,signal:AbortSignal){
 return async (d:AnySeriesDef,cosd:string)=>{
  const e=await fetchFredCsv(codeOf(d),{fetch:deps.fetch,now:deps.now,sleep:deps.sleep,signal,cosd});
  return {...e,adapter:d.source!.adapter};
 };
}
export function parseOfficial(d:AnySeriesDef,bytes:Uint8Array){
 return parseFredCsv(bytes,{seriesId:d.id,code:codeOf(d),period:d.period});
}
