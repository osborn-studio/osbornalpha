import type {PacketValue} from '@/lib/company/handlers/packet';
type Section=Record<'IS'|'BS'|'CF',{values:Record<string,Pick<PacketValue,'factId'>&{withheld?:string;grade?:'file'}>}[]>;
import {createHandleRegistry,type EvidencePack} from '@/lib/copilot/evidence-pack';
import {productionResolver} from '@/lib/evidence';
import {gradeOf} from '@/lib/evidence/grade';
import {asOfFromDate} from '@/lib/evidence/ref';
import type {Resolver} from '@/lib/evidence/resolve';

interface FactResponse {
  annual?:Section;
  recent?:Section;
  asOf?:string;
  clipped?:{annual:number;recent:number};
  factProvenance?:Record<string,{factIds:string[]}>;
  result?:unknown;
  status?:string|number;
}

export async function factsPack(tool:'financials'|'dcf',data:FactResponse,handles=createHandleRegistry(),
  resolver?:Resolver,now=new Date()):Promise<EvidencePack>{
  const ids=new Set<string>(), blocked=new Set<string>(), fileIds=new Set<string>();
  if(tool==='financials'){
    for(const section of [data?.annual,data?.recent]){
      if(!section)continue;
      for(const row of [...section.IS,...section.BS,...section.CF]){
        for(const cell of Object.values(row.values)){
          if('withheld' in cell)blocked.add(cell.factId);
          else {
            ids.add(cell.factId);
            if(cell.grade==='file')fileIds.add(cell.factId);
          }
        }
      }
    }
  }else{
    for(const leaf of Object.values(data?.factProvenance??{})){
      for(const id of leaf.factIds)ids.add(id);
    }
  }
  for(const id of blocked)ids.delete(id);
  const as_of=asOfFromDate(data?.asOf??now.toISOString().slice(0,10));
  const refs=[...ids].map(id=>({v:1,kind:'financial_fact',id,as_of} as const));
  const pack:EvidencePack={tool,rows:[],omitted:0};
  if(refs.length){
    // Resolve the original decimals, including unscaled leaf inputs behind composite DCF assumptions.
    const {resolved}=await (resolver??productionResolver()).resolve(refs,{audience:'public',locale:'zh',now});
    for(const {ref,state,display,drawer} of resolved){
      const grade=drawer&&'source' in drawer?gradeOf(drawer):'incomplete';
      const slots=display.fact?.slots;
      const value=slots?.value;
      if(state!=='ok'||grade==='incomplete'||!value||typeof value==='string'){
        blocked.add(ref.id);
        continue;
      }
      const label=[display.label.zh,slots.concept,slots.duration].join(' · ');
      pack.rows.push(handles.assign('F',{ref,label,publisher:drawer&&'source' in drawer?drawer.source.publisher:undefined,...value,period:display.period,grade:fileIds.has(ref.id)?'file':grade}));
    }
  }
  const notes=[];
  if(blocked.size)notes.push(`有 ${blocked.size} 项披露事实暂不可引用`);
  if(data?.clipped&&(data.clipped.annual||data.clipped.recent))notes.push(`clipped 年度 ${data.clipped.annual}，近期 ${data.clipped.recent}`);
  if(data?.status==='unavailable')notes.push('估值输入不完整');
  if(!pack.rows.length&&!notes.length)notes.push('暂无可引用的披露事实');
  if(notes.length)pack.note=notes.join('。');
  return pack;
}
