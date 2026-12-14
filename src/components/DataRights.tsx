'use client';

import Link from 'next/link';
import { createContext, useContext, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { DisplayAccess, displayRights } from '@/lib/sources/display';

const Rights = createContext<ReturnType<typeof displayRights> | null>(null);
export function RightsProvider({ value, children }: { value: ReturnType<typeof displayRights>; children?: React.ReactNode }) {
  return <Rights.Provider value={value}>{children}</Rights.Provider>;
}
export const useRights = () => useContext(Rights);

export function AudienceMarker({ access }: { access?: DisplayAccess }) {
  if (!access?.marker) return null;
  return <Marker audience={access.marker} />;
}

function Marker({ audience }: { audience: 'signed_in' | 'admin' }) {
  const t = useTranslations('common.rights');
  return <span title={t('audience', { audience })}
    className="ml-auto inline-flex shrink-0 rounded border border-dashed border-border px-2 py-0.5 text-[11px] font-normal text-text-dim">
    {t('admin')}
  </span>;
}

export function SchemeMarker() {
  const access = useRights()?.scheme;
  return access?.marker ? <AudienceMarker access={access} /> : null;
}

export function Unavailable({ access, kind = 'unavailable' }: {
  access?: DisplayAccess; kind?: 'quotes' | 'market' | 'scheme' | 'unavailable';
}) {
  const t = useTranslations('common.rights');
  const block = kind === 'market' || kind === 'scheme';
  return <div className={block ? 'card-base space-y-2 text-sm' : 'flex flex-wrap items-center gap-2 text-sm text-text-dim'}>
    <span className={block ? 'font-semibold' : undefined}>{t(kind === 'scheme' ? 'unavailable' : kind)}</span>
    {block && <p className="text-xs text-text-dim">{t(kind === 'market' ? 'marketDetail' : 'schemeDetail')}</p>}
    {block && <Link className="text-xs" href={kind === 'scheme' ? '/intel/industries?scheme=sic' : '/about'}>{t(kind === 'scheme' ? 'sic' : 'sources')} →</Link>}
    {access?.login && <Link className="ml-2 rounded border border-border px-2 py-1 text-xs" href="/login">{t('login')}</Link>}
  </div>;
}

export function QuoteHint() {
  const access = useRights()?.quotes;
  return access && !access.allowed ? <Hint login={access.login} /> : null;
}

function Hint({ login }: { login: boolean }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations('common.rights');
  return <span className="group relative ml-1 inline-block" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button type="button" aria-label={t('quotes')} aria-expanded={open} onClick={() => setOpen(!open)}
      className="inline-flex size-5 items-center justify-center rounded-full border border-border text-xs text-text-dim">?</button>
    <span role="tooltip" className={`absolute right-0 top-full z-20 whitespace-nowrap rounded border border-border bg-bg-card px-2 py-1 text-xs text-text shadow group-hover:block ${open ? 'block' : 'hidden'}`}>
      {t('quotes')}{login && <Link className="ml-2" href="/login">{t('login')}</Link>}
    </span>
  </span>;
}
