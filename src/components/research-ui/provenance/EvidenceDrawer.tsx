'use client';

import {useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {SourceDrawer,SourceDrawerShell} from '@/components/research-ui/source-drawer/SourceDrawer';
import type {SourceDrawerInput} from '@/components/research-ui/source-drawer/types';
import type {PackRow} from '@/lib/copilot/evidence-pack';

export function EvidenceDrawer({source,onClose,raw=false}:{raw?:boolean;source:Pick<PackRow,'label'|'ref'|'value_text'|'unit'>;onClose:()=>void}){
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
      const value=raw&&current?current.value_text+' '+current.unit:source.value_text+' '+source.unit;
      const extras={title:source.label,as_of:source.ref?.as_of,value};
      if(!raw&&current&&current.value_text!==source.value_text){
        setInput({variant:'revised',payload:drawer,extras,revised:{
          frozen:{value,available_at:source.ref!.as_of},
          current:{value:current.value_text+' '+current.unit,available_at:display.available_at},
        }});
      }else setInput({variant:'ok',payload:drawer,extras});
    }
    load().catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[source,locale,raw]);
  return input?<SourceDrawer input={input} onClose={onClose}/>:<SourceDrawerShell title={source.label} mark="fact" onClose={onClose}>
    <p role="status" className="p-4 text-sm">{t(failed?'unavailable':'loading')}</p>
  </SourceDrawerShell>;
}
