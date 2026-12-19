'use client';

import {Fragment,useEffect,useState,type ReactNode} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {Num} from '@/components/research-ui/provenance/Num';
import {SourceDrawer,SourceDrawerShell} from '@/components/research-ui/source-drawer/SourceDrawer';
import type {SourceDrawerInput} from '@/components/research-ui/source-drawer/types';
import type {AnnotatedOutput,Annotation,Answer} from '@/lib/copilot/citation/events';
import type {PackRow} from '@/lib/copilot/evidence-pack';
import {CalcPanel} from './CalcPanel';
import {CitedSources} from './CitedSources';
import {ProvenanceSummary} from './ProvenanceSummary';

function segments({text,citations}:Answer,render:(item:Annotation,claim:string)=>ReactNode){
  const pieces:ReactNode[]=[];
  let offset=0;
  for(const item of citations){
    pieces.push(text.slice(offset,item.start),render(item,text.slice(item.start,item.end)));
    offset=item.end;
  }
  return [...pieces,text.slice(offset)];
}

export function copyAnnotated(answer:Answer,label:(key:Annotation['class'])=>string){
  return segments(answer,(item,claim)=>claim+'['+(item.class==='sourced'?item.handle:label(item.class))+']').join('');
}

function EvidenceDrawer({source,onClose}:{source:PackRow;onClose:()=>void}){
  const locale=useLocale();
  const t=useTranslations('market.copilot.citation');
  const [input,setInput]=useState<SourceDrawerInput|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const bytes=new TextEncoder().encode(JSON.stringify(source.ref));
      const ref=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      const response=await fetch('/api/evidence/resolve?'+new URLSearchParams({ref,locale}),{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('unavailable');
      const {state,drawer,display}=await response.json();
      if(state!=='ok'||!drawer?.source)throw Error('unavailable');
      const current=display?.fact?.slots?.value;
      const value=source.value_text+' '+source.unit;
      const extras={title:source.label,as_of:source.ref?.as_of,value};
      if(current&&current.value_text!==source.value_text){
        setInput({variant:'revised',payload:drawer,extras,revised:{
          frozen:{value,available_at:source.ref!.as_of},
          current:{value:current.value_text+' '+current.unit,available_at:display.available_at},
        }});
      }else setInput({variant:'ok',payload:drawer,extras});
    }
    load().catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[source,locale]);
  return input?<SourceDrawer input={input} onClose={onClose}/>:<SourceDrawerShell title={source.label} mark="fact" onClose={onClose}>
    <p role="status" className="p-4 text-sm">{t(failed?'unavailable':'loading')}</p>
  </SourceDrawerShell>;
}

export function AnswerWithProvenance({answer,provenance,failedTools=[],children}:AnnotatedOutput&{failedTools?:string[];children?:ReactNode}){
  const t=useTranslations('market.copilot.citation');
  const {summary,sources}=provenance;
  const byId=new Map(sources.map(s=>[s.handle,s]));
  const [source,openSource]=useState<PackRow|null>(null);
  const [calc,openCalc]=useState<Annotation|null>(null);
  const claim=(c:Annotation)=>answer.text.slice(c.start,c.end);
  const touch='relative after:absolute after:-inset-y-3 after:inset-x-0 sm:after:hidden';
  const inline=(c:Annotation,text:string)=>{
    const s=c.handle?byId.get(c.handle):undefined;
    const inputs=(c.inputs??[]).flatMap(h=>byId.get(h)??[]);
    const live=s?.live??inputs.find(r=>r.live)?.live;
    let number:ReactNode;
    if(c.class==='mismatch'){
      const click=c.expr?()=>openCalc(c):s?.ref?()=>openSource(s):null;
      const body=<>{text} <span className="rounded border border-rose-400/50 px-1 text-[10px]">{t('mismatch')}</span></>;
      number=click?<button type="button" className={touch+' border-b border-dotted border-rose-400 text-rose-400'} onClick={click}>{body}</button>:<span className="text-rose-400">{body}</span>;
    }else if(c.class==='derived'){
      number=<Num className={touch} prov={{kind:'derived',expr:c.expr!,inputs:inputs.map(r=>({
        handle:r.handle,label:r.label,valueText:r.value_text,unit:r.unit,ref:r.ref??undefined,
      }))}} onOpen={()=>openCalc(c)}>{text}</Num>;
    }else if(c.class==='live'&&live){
      const value=<Num prov={{kind:'live',source:live.source,fetchedAt:live.fetched_at}}>{text}</Num>;
      number=<span title={live.source+' · '+live.fetched_at}>{c.expr?<button type="button" onClick={()=>openCalc(c)}>{value}</button>:value}</span>;
    }else if(c.class==='sourced'&&s?.grade&&s.ref){
      number=<Num className={touch} prov={{kind:s.grade,ref:s.ref}} onOpen={()=>openSource(s)}>{text}</Num>;
    }else number=<Num prov={{kind:'none'}}>{text}</Num>;
    return <Fragment key={c.ordinal}>{number}{s&&<sup className="ml-0.5 font-mono text-[10px] text-accent">{s.handle}</sup>}</Fragment>;
  };
  return <div className="min-w-0 break-words">
    {failedTools.length>0&&<p className="mb-3 text-xs text-warn">{t('toolFailure',{tools:failedTools.join(', ')})}</p>}
    <ProvenanceSummary summary={summary}/>
    <div className="whitespace-pre-wrap text-sm leading-8">{segments(answer,inline)}</div>
    {summary.unsourced>0&&<p className="mt-3 rounded border border-dashed border-border p-2 text-xs text-text-dim">{t('noSource',{count:summary.unsourced})}</p>}
    {answer.citations.filter(c=>c.class==='mismatch').map(c=>
      <p key={c.ordinal} className="mt-2 rounded border border-rose-400/40 p-2 text-xs text-rose-400">
        {t('mismatch')} · {c.check==='mismatch'?t('comparison',{claim:claim(c),name:c.handle??t('recomputed'),value:[c.result,c.unit].join(' ').trim()}):
          t(c.check==='unknown_handle'?'unknown_handle':c.check==='bad_expr'?'bad_expr':'unresolved')}
      </p>)}
    {sources.some(s=>s.grade==='file'&&s.ref?.kind==='financial_fact')&&<p className="mt-3 text-xs text-text-dim">{t('fileWarning')}</p>}
    {children}
    <CitedSources sources={sources} onOpen={openSource}/>
    {source?<EvidenceDrawer source={source} onClose={()=>openSource(null)}/>:calc&&
      <CalcPanel item={calc} claim={claim(calc)} sources={sources} onOpen={openSource} onClose={()=>openCalc(null)}/>}
  </div>;
}
