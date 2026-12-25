'use client';

import {useState,type ReactNode} from 'react';
import {Num} from './Num';
import {EvidenceDrawer} from './EvidenceDrawer';
import {SourceDrawerShell} from '../source-drawer/SourceDrawer';
import type {DerivedInput} from './types';

/** Keep the frozen text separate from the rounded display and resolve only on demand. */
export function EvidenceNumber({input,children,grade='value'}:{
  input:DerivedInput;children:ReactNode;grade?:'value'|'file';
}){
  const [open,setOpen]=useState(false);
  if(!input.ref)return <Num prov={{kind:'none'}}>{children}</Num>;
  return <>
    <Num prov={{kind:grade,ref:input.ref}} onOpen={()=>setOpen(true)}>{children}</Num>
    {open&&<EvidenceDrawer source={{label:input.label,value_text:input.valueText,unit:input.unit,ref:input.ref}} onClose={()=>setOpen(false)}/>}
  </>;
}

export function Calculation({expr,inputs,children,details,judgment=false}:{
  expr:string;inputs:DerivedInput[];children:ReactNode;details?:ReactNode;judgment?:boolean;
}){
  const [open,setOpen]=useState(false);
  return <>
    <Num prov={{kind:'derived',expr,inputs}} onOpen={()=>setOpen(true)}>{children}</Num>
    {open&&<SourceDrawerShell mark={judgment?'judgment':'fact'} title={expr} onClose={()=>setOpen(false)}>
      <div className="space-y-3 break-words p-4 text-sm">
        <p className="font-mono">{expr} = {children}</p>
        {inputs.map(i=><div key={i.handle} className="flex flex-wrap justify-between gap-2">
          <span>{i.label}</span>
          {i.ref?<EvidenceNumber input={i}>{i.valueText} {i.unit}</EvidenceNumber>:<span className="break-all font-mono">{i.valueText} {i.unit}</span>}
        </div>)}
        {details}
      </div>
    </SourceDrawerShell>}
  </>;
}
