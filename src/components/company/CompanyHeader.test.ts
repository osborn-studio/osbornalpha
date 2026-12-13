import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextIntlClientProvider} from 'next-intl';
import {afterEach,describe,expect,it,vi} from 'vitest';
import en from '../../../messages/en/company.json';
import zh from '../../../messages/zh/company.json';
import enResearch from '../../../messages/en/research.json';
import zhResearch from '../../../messages/zh/research.json';
import enMarket from '../../../messages/en/market.json';
import zhMarket from '../../../messages/zh/market.json';
import enTracking from '../../../messages/en/tracking.json';
import zhTracking from '../../../messages/zh/tracking.json';
import type {CompanyPageData} from '@/lib/company/page-data';
import type {CoverageRow} from '@/lib/company/types';
import * as fetchHook from './useCompanyFetch';
import {CompanyHeader} from './CompanyHeader';

// Synthetic public coverage inputs, rendered by the real header and translations.
// Static rendering runs no effects, fetches, live probes or writes.
const coverage=(overrides:Partial<CoverageRow>={}):CoverageRow=>({
 issuer_id:'test-issuer',market:'US',filings_count:1,facts_count:1,concepts_covered:1,
 earliest_period_end:'2025-09-30',latest_period_end:'2025-09-30',latest_available_date:'2025-10-31',
 citation_summary:{linked:0,pending:0,edgar:1},scope_last_success_at:'2026-11-02T03:00:00Z',
 scope_last_status:'failed',based_on_rev:1,rebuilt_at:'2026-11-08T00:00:00Z',rebuild_id:'test',rebuild_batch_id:'test',...overrides,
});
function render(locale:'en'|'zh',cov:CoverageRow|null,foreignPublic=false,asOf:string|null=null){
 const data:CompanyPageData={
  ticker:'TEST',publicTicker:'TEST',today:'2026-11-08',market:'US',
  issuer:{issuer_id:'test-issuer',status:'active',names:{en:'Test issuer',zh:null},identifiers:{cik:null,lei:null,usci:null},securities:[]},
  coverage:cov,coverageAll:cov?[cov]:[],streams:[],factState:cov?'ok':'no_facts',errorCode:null,
 };
 return renderToStaticMarkup(createElement(NextIntlClientProvider,{
  locale,timeZone:'UTC',messages:{research:locale==='en'?enResearch:zhResearch,company:locale==='en'?en:zh,market:locale==='en'?enMarket:zhMarket,tracking:locale==='en'?enTracking:zhTracking},
  children:createElement(CompanyHeader,{data,view:'overview',asOf,locale,foreignPublic}),
 }));
}
const pair=(html:string,label:string)=>[...html.matchAll(/<div\b[^>]*><span\b[^>]*>([^<]*)<\/span>([\s\S]*?)<\/div>/g)].find(m=>m[1]===label)?.[2];

for(const locale of ['en','zh'] as const){
 const t=(locale==='en'?en:zh).header;
 describe(`rendered company sync dates (${locale})`,()=>{
  it('labels the retained success date as success and reports failure without a failure date',()=>{
   const html=render(locale,coverage());
   expect(pair(html,t.lastSync)).toContain('2026-11-02');
   expect(html).toContain(t.lastSyncFailed);
   expect(pair(html,t.lastSyncFailed)).toBeUndefined();
   expect(pair(html,t.latestPeriod)).toContain('2025-09-30');
   expect(pair(html,t.latestFiling)).toContain('2025-10-31');
   expect(pair(html,t.citations)).toContain('edgar 1');
  });
  it.each(['success',null] as const)('keeps the last-success date with status %s without inventing a failure',status=>{
   const html=render(locale,coverage({scope_last_status:status}));
   expect(pair(html,t.lastSync)).toContain('2026-11-02');
   expect(html).not.toContain(t.lastSyncFailed);
  });
  it.each(['failed','success',null] as const)('keeps an unavailable success date unavailable with status %s',status=>{
   const html=render(locale,coverage({scope_last_status:status,scope_last_success_at:null,latest_period_end:null,latest_available_date:null}));
   expect(pair(html,t.lastSync)).toContain(t.none);
   expect(pair(html,t.latestPeriod)).toContain(t.none);
   expect(pair(html,t.latestFiling)).toContain(t.none);
   expect(html.includes(t.lastSyncFailed)).toBe(status==='failed');
   expect(html).not.toContain('2026-11-08');
  });
  it('keeps absent coverage unavailable without fabricating sync state',()=>{
   const html=render(locale,null);
   expect(html).toContain(t.noFacts);
   expect(pair(html,t.lastSync)).toBeUndefined();
   expect(html).not.toContain(t.lastSyncFailed);
  });
 });
}

for(const locale of ['zh','en'] as const){
 it(`shared header and chain (${locale})`,()=>{
  const html=render(locale,coverage());
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  expect(html).toContain('data-research-page-header');
  expect(html).toContain('data-freshness="missing"');
  expect(html).toContain('href="/intel/companies"');
  expect(html).toMatch(/<span[^>]*data-testid="chain-chip-foreign"/);
  expect(html).toContain(locale==='zh'?'未服务':'Not served');
  expect(html).not.toContain('href="/intel/foreign-research');
  expect(render(locale,coverage(),true)).toContain('href="/intel/foreign-research?ticker=TEST"');
 });
}

function mockFreshness(status:string){
  const original=fetchHook.useCompanyFetch;
  vi.spyOn(fetchHook,'useCompanyFetch').mockImplementation((url)=>url==='/api/companies/freshness'?{
   state:status==='loading'?{status:'loading'}:status==='request-error'?{status:'error',code:'internal'}:{status:'ok',data:{datasets:[{dataset:'facts.us',status}]}},retry:()=>{},
  } as ReturnType<typeof original>:original(url));
}

afterEach(()=>vi.restoreAllMocks());
for(const locale of ['zh','en'] as const){
 it.each(['fresh','stale','error','missing','unknown','loading','request-error'])('header freshness %s ('+locale+')',status=>{
  mockFreshness(status);
  const html=render(locale,coverage());
  expect(html).toContain(`data-freshness="${status==='request-error'?'error':status==='unknown'||status==='loading'?'missing':status}"`);
  if(status==='request-error') expect(html).toContain((locale==='zh'?zh:en).states.retry);
 });
 it('uses the recomputed replay date when loaded',()=>{
  const original=fetchHook.useCompanyFetch;
  vi.spyOn(fetchHook,'useCompanyFetch').mockImplementation((url)=>url?.includes('/filings')?{state:{status:'ok',data:{filings:[{availableDate:'2024-10-01'}]}},retry:()=>{}} as ReturnType<typeof original>:original(url));
  const html=render(locale,coverage(),false,'2024-12-01');
  expect(html.match(/data-freshness=[\s\S]*?<\/span><\/span>/)?.[0]).toContain('2024-10-01');
 });
}

for(const status of ['loading','error'] as const) it(`replay ${status} never leaks coverage freshness`,()=>{
 const original=fetchHook.useCompanyFetch;
 vi.spyOn(fetchHook,'useCompanyFetch').mockImplementation(url=>url?.includes('/filings')?{state:status==='loading'?{status}:{status,code:'internal',httpStatus:500},retry:()=>{}} as ReturnType<typeof original>:original(url));
 expect(render('en',coverage(),false,'2024-12-01')).not.toContain('2025-10-31');
});

const {parse}=createRequire(import.meta.url)('next/dist/compiled/node-html-parser');

for(const locale of ['zh','en'] as const) it(`shows localized dataset statuses (${locale})`,()=>{
 const labels=(locale==='zh'?zhResearch:enResearch).freshness.status;
 for(const status of ['fresh','stale','error','missing','unknown'] as const){
  mockFreshness(status);
  const text=parse(render(locale,coverage())).querySelector('[data-testid="data-status"]').innerHTML.replace(/<[^>]+>/g,' ');
  const label=status==='unknown'?(locale==='zh'?'未知':'Unknown'):labels[status];
  expect.soft(text).toContain(label);
  expect.soft(text).not.toMatch(new RegExp(`\\b${status}\\b`));
  vi.restoreAllMocks();
 }
});

it('gives the action controls touch targets and the caption its own mobile row',()=>{
 const row=parse(render('zh',coverage())).querySelector('[data-testid="company-actions"]');
 expect(row,'company-actions row').toBeTruthy();
 expect(row.classList.value).toContain('gap-y-3');
 const caption=row.querySelector('[data-testid="company-actions-caption"]');
 expect(caption.classList.value).toEqual(expect.arrayContaining(['basis-full','sm:ml-auto']));
 expect(caption.classList.value).not.toContain('ml-auto');
 for(const control of row.querySelectorAll('button,summary'))expect(control.classList.value).toContain('min-h-11');
});

it.each([['en','DCF valuation'],['zh','DCF 估值']] as const)('links to DCF for the current ticker (%s)',(locale,label)=>{
 const link=parse(render(locale,coverage())).querySelector('a[href="/tools/dcf?ticker=TEST"]');
 expect(link?.text).toBe(label);
});
