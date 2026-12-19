import {gradeOf} from '@/lib/evidence/grade';
import type {ObservationRow} from '@/lib/macro/types';
import {createHandleRegistry,type EvidencePack} from '@/lib/copilot/evidence-pack';
import {seriesAllowed} from '@/lib/macro/audience';
import {seriesById} from '@/lib/macro/series-registry';
import {macroRouteDeps,requireSessionUser} from '@/lib/macro/route-helpers';
import type {ToolCtx} from '../tools';

type Entry=ObservationRow & {archive?:{fetch_url:string|null;sha256:string|null}};
async function readSeries(id:string,daily:boolean,asOf:string,limit:number):Promise<Entry[]>{
  const auth=await requireSessionUser();
  if(!auth.ok)return [];
  const from=daily?new Date(Date.parse(asOf)-730*86400000).toISOString().slice(0,10):undefined;
  const {db}=macroRouteDeps(auth.session);
  const history=(await db.seriesHistory(id,{from,asOf,maxRows:5000})).slice(-limit);
  const archives=await db.retrievalsByIds(history.flatMap(r=>r.retrieval_id?[r.retrieval_id]:[]));
  return history.map(r=>({...r,archive:archives.find(a=>a.retrieval_id===r.retrieval_id)}));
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
  const history=await read(source.id,source.period==='day',as_of,limit).catch(()=>[]);
  const handles=ctx.handles??createHandleRegistry();
  const selected=history.slice(-limit).reverse();
  const rows=selected.flatMap(r=>{
    const grade=gradeOf({
      source:{publisher:source.source?.publisher.zh??'',adapter:source.source?.adapter??'',
        url:r.archive?.fetch_url??null,locator:r.locator?JSON.stringify(r.locator):null,evidence_sha256:r.archive?.sha256??null},
      times:{period:r.period_end,available_at:r.available_at,ingested_at:r.ingested_at},
      transform:{code_version:r.code_version,mapping_version:null,method_version:null},
    });
    if(grade==='incomplete')return [];
    return [handles.assign('M',{
      publisher:source.source?.publisher.zh,label:source.id+' · '+source.name.zh,value_text:r.value_text,unit:source.unit,period:r.period_end,
      grade,ref:{v:1,kind:'macro_observation',id:r.observation_id,as_of},
    })];
  });
  return {tool,rows,omitted:0,...(rows.length<selected.length?{note:'不提供：部分观测出处不完整'}:!rows.length?{note:'暂无可引用的观测'}:{})};
}
