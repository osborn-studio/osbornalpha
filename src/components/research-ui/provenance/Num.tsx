'use client';

import {Children,isValidElement,type ReactNode} from 'react';
import {useTranslations} from 'next-intl';
import type {Prov} from './types';

export function numModel({kind}:Prov) {
  const open=kind==='value'||kind==='file'||kind==='derived'?kind:null;
  const tag=kind==='file'||kind==='live'||kind==='none'?kind:null;
  return {dataProv:kind,interactive:open!==null,open,tag,prefix:kind==='derived'?'=':null};
}

function numberText(children:ReactNode):string {
  return Children.toArray(children).map(child=>{
    if(isValidElement<{children?:ReactNode}>(child))return numberText(child.props.children);
    return typeof child==='object'?'':String(child);
  }).join('');
}

const tagStyle={file:'border-solid',live:'border-dotted',none:'border-dashed'};

export function Num({prov,children,onOpen,className=''}:{
  prov:Prov;children:ReactNode;onOpen?:(prov:Prov)=>void;className?:string;
}) {
  const t=useTranslations('research.provenance');
  const {dataProv,open,tag,prefix}=numModel(prov);
  const base=`font-mono tabular-nums ${className}`;
  const badge=tag && <span className={`ml-1 rounded-[4px] border px-1 font-sans text-[10px] text-text-dim ${tagStyle[tag]}`}>{t(`tag.${tag}`)}</span>;
  if(!open)return <span title={prov.kind==='live'?prov.source+' · '+prov.fetchedAt:undefined} data-prov={dataProv} className={`${base} ${dataProv==='none'?'text-text-muted':''}`}>{children}{badge}</span>;

  const line=open==='file'?'border-b border-solid border-text-dim':'border-b border-dotted border-accent';
  return <button type="button" data-prov={dataProv} aria-label={t(`open.${open}`,{text:numberText(children)})}
    className={`${line} ${base} focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent`}
    onClick={()=>onOpen?.(prov)}>
    {prefix && <span className="text-accent">{prefix}</span>}{children}{badge}
  </button>;
}
