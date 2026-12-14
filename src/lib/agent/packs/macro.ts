import {createHandleRegistry,type EvidencePack} from '@/lib/copilot/evidence-pack';
import {seriesAllowed} from '@/lib/macro/audience';
import {seriesById} from '@/lib/macro/series-registry';
import {macroRouteDeps,requireSessionUser} from '@/lib/macro/route-helpers';
import type {ToolCtx} from '../tools';

async function readSeries(id:string,daily:boolean,asOf:string){
  const auth=await requireSessionUser();
  if(!auth.ok)return [];
  const from=daily?new Date(Date.parse(asOf)-730*86400000).toISOString().slice(0,10):undefined;
  return macroRouteDeps(auth.session).db.seriesHistory(id,{from,asOf,maxRows:5000});
}

export async function macroPack({series_id,periods}:{series_id:string;periods?:number},ctx:ToolCtx,
  read=readSeries):Promise<EvidencePack>{
  const tool='macro_series';
  const def=seriesById(series_id);
  const source=def?.aliasOf?seriesById(def.aliasOf):def;
  if(!source||def?.status!=='active'||source.status!=='active'||source.source?.rights==='third_party'
    ||!seriesAllowed(series_id,ctx.viewer??'anon'))return {tool,rows:[],omitted:0,note:'不提供：序列不存在或受限'};
  const as_of=ctx.asOf??new Date().toISOString();
  const limit=Number.isInteger(periods)?Math.max(1,Math.min(24,periods!)):8;
  const history=await read(source.id,source.period==='day',as_of).catch(()=>[]);
  const handles=ctx.handles??createHandleRegistry();
  const rows=history.slice(-limit).reverse().map(r=>handles.assign('M',{
    label:source.id+' · '+source.name.zh,value_text:r.value_text,unit:source.unit,period:r.period_end,
    grade:r.locator?'value':'file',ref:{v:1,kind:'macro_observation',id:r.observation_id,as_of},
  }));
  return {tool,rows,omitted:0,...(!rows.length?{note:'暂无可引用的观测'}:{})};
}
