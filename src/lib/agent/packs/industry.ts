import {sicReplayUrl} from '@/lib/evidence/resolvers/industry';
import {gradeOf} from '@/lib/evidence/grade';
import {createHandleRegistry,type EvidencePack} from '@/lib/copilot/evidence-pack';
import {datasetAllowed} from '@/lib/industry/audience';
import {industryDetailView,SIC_METRICS,SCHEME_VERSION} from '@/lib/industry/read';
import type {ToolCtx} from '../tools';

async function activeCells(code:string,metric:typeof SIC_METRICS[number],now:Date){
  const {publicReadDeps}=await import('@/lib/industry/public-deps');
  const view=await industryDetailView(publicReadDeps(now),{
    scheme:'sic',version:SCHEME_VERSION.sic,code,metrics:[metric],durations:null,window:'all',
  });
  if(view.state!=='ok'||!view.header?.activatedAt||Date.parse(view.header.activatedAt)>now.getTime())return [];
  const {runId,activatedAt,methodVersion}=view.header;
  return view.series.filter(c=>c.metric===metric&&c.code===code).map(c=>({...c,runId,activatedAt,methodVersion}));
}

export async function industryPack(args:{scheme:string;code:string;metric:string},ctx:ToolCtx,
  read:(code:string,metric:typeof SIC_METRICS[number],now:Date)=>Promise<{
    runId:string;periodStart:string;periodEnd:string;value:string|null;unit:string;duration:string;
    activatedAt:string;updatedAt:string|null;manifestHash:string|null;methodVersion:string
  }[]>=activeCells):Promise<EvidencePack>{
  const tool='industry_metrics';
  const metric=SIC_METRICS.find(m=>m===args.metric);
  if(args.scheme!=='sic'||!metric||!/^[A-Za-z0-9.]{1,16}$/.test(args.code)
    ||!datasetAllowed('scheme:sic:sec-current',ctx.viewer??'anon')){
    return {tool,rows:[],omitted:0,note:'不提供：行业方案、代码或指标不可用'};
  }
  const as_of=ctx.asOf??new Date().toISOString();
  const cells=await read(args.code,metric,new Date(as_of)).catch(()=>[]);
  const handles=ctx.handles??createHandleRegistry();
  const rows=cells.flatMap(c=>{
    const grade=gradeOf({
      source:{publisher:'OsbornAlpha',adapter:'SIC',url:sicReplayUrl(args.code,c.runId,metric,c.duration,c.periodEnd),
        locator:[args.code,metric,c.duration,c.periodEnd].join(':'),evidence_sha256:c.manifestHash},
      times:{period:c.periodEnd,available_at:c.activatedAt,ingested_at:c.updatedAt},
      transform:{method_version:c.methodVersion,code_version:null,mapping_version:null},
    });
    if(grade==='incomplete'||c.value===null)return [];
    return [handles.assign('I',{
      publisher:"OsbornAlpha · SIC",label:`SIC ${args.code} · ${metric}`,period:c.periodEnd,value_text:c.value,unit:c.unit,grade,
      ref:{v:1,kind:'industry_metric',id:[c.runId,args.code,metric,c.periodStart,c.periodEnd].join(':'),as_of},
    })];
  });
  return {tool,rows,omitted:0,...(rows.length<cells.length?{note:'不提供：部分行业指标缺值或出处不完整'}:!rows.length?{note:'不提供：行业数据受限或暂无生效值'}:{})};
}
