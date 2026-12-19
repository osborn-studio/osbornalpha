'use client';

import type {ReactNode} from 'react';
import {useTranslations} from 'next-intl';
import type {LiveQuote} from '@/lib/hooks/useQuote';
import {Unavailable,useRights} from '@/components/DataRights';
import {Num} from './Num';
import {ProvScope} from './ProvScope';

export function LiveRegion({source,fetchedAt,blocked,children,mixed=false}:{
  source?:string;fetchedAt?:string;blocked?:boolean;children:ReactNode;mixed?:boolean;
}){
  const access=useRights()?.quotes;
  const t=useTranslations('market.pageEvidence');
  if(blocked)return <Unavailable access={access} kind="quotes"/>;
  const valid=fetchedAt&&Number.isFinite(Date.parse(fetchedAt));
  const name=source||t('unknown');
  return <ProvScope scope={valid?"live":"ui"} source={name} fetchedAt={fetchedAt}>
    {valid&&<div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-text-dim">
      <span className="rounded border border-dotted border-border px-2 py-1">
        ○ {t('live',{source:name,time:new Date(fetchedAt).toLocaleTimeString()})}
      </span>
      {mixed&&<span>{t('mixed')}</span>}
    </div>}
    {children}
  </ProvScope>;
}

export function quoteSources(quotes:Record<string,LiveQuote|null>){
  return [...new Set(Object.values(quotes).map(q=>q?.source).filter(Boolean))].join(' / ');
}

export function LivePrice({quote}:{quote:LiveQuote}){
  const t=useTranslations('market.pageEvidence');
  const prov={kind:'live' as const,source:quote.source,fetchedAt:quote.fetchedAt??quote.updated_at};
  return <div className="flex flex-wrap gap-3 text-xs" title={quote.source+' · '+prov.fetchedAt}>
    <span>{t('price')} {quote.price>0?<Num prov={prov}>{quote.price.toLocaleString()} {quote.currency}</Num>:'—'}</span>
    <span>{t('cap')} {quote.market_cap!=null&&quote.market_cap>0?<Num prov={prov}>{quote.market_cap.toLocaleString()} {quote.currency}</Num>:'—'}</span>
  </div>;
}
