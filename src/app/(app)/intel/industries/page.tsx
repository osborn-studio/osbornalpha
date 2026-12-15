// src/app/(app)/intel/industries/page.tsx
// Industry list (spec §8.2; canvas "Main", "List-Table", "States", "M-List"). Server component:
// selectors are search params (scheme, level, metric, duration, view), data comes from the read model
// over the anon client (RLS licence gate) or, for an admin on an unlicensed scheme, the flagged
// internal preview. States: error (with the last good view when there is one), unlicensed, empty,
// stale, reconstruction, SIC navigation. Every number is a source-drawer button; the heatmap has a
// table view. Valuations render "not enabled" until the deferred I-3 pipeline publishes.
import {metricsForDisplay,countIndustryValues} from '@/components/industries/display-model';
import Link from 'next/link';
import {getLocale,getTranslations} from 'next-intl/server';
import {Heatmap} from '@/components/industries/Heatmap';
import {ListTable} from '@/components/industries/ListTable';
import {RunHeaderBar} from '@/components/industries/RunHeaderBar';
import {LinkMenu,LinkSegment,SchemeLevelSwitch,SchemeSwitch} from '@/components/industries/SchemeLevelSwitch';
import {SourceDrawerProvider} from '@/components/industries/SourceDrawer';
import {PageHeader,ResearchFooter} from '@/components/research-ui';
import {StateNotice} from '@/components/industries/StateNotice';
import {ValuationSnapshot} from '@/components/industries/ValuationSnapshot';
import {INDUSTRIES_PATH,constituentsPath,flatSearch,hrefWith,industryPath,nodeName} from '@/components/industries/hrefs';
import {durationsForScheme,SOURCES,industryListView} from '@/lib/industry/read';

import { Unavailable } from '@/components/DataRights';
import {viewerLevel} from '@/lib/sources/audience';
import {displayRights} from '@/lib/sources/display';

export const dynamic='force-dynamic';

export default async function IndustriesPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const search=flatSearch(await searchParams);
  const access=displayRights(await viewerLevel()).scheme;
  if(search.scheme==='sw2021' && !access.allowed)return <Unavailable kind="scheme" access={access} />;
  if(search.scheme==='sw2021')return (await import('./cn-load')).loadCnList(search);
  const {publicReadDeps}=await import('@/lib/industry/public-deps');
  const {listQueryFromSearch,loadView}=await import('@/lib/industry/page-data');
  const q=listQueryFromSearch(search);
  const {view:mode,...query}=q;
  const load=await loadView(`list:${JSON.stringify(query)}`,deps=>industryListView(deps,query),{scheme:query.scheme});
  const t=await getTranslations('industries');
  const locale=(await getLocale())==='en'?'en':'zh';
  const v=load.view;
  const swPublic=access.allowed && await Promise.resolve().then(()=>publicReadDeps(new Date()).db.isDatasetPublic('scheme:sw2021:2021')).catch(()=>false);
  const header=v?.state==='ok'&&v.kind==='aggregate'?v.header:null;
  const navigationNodes=v?.state==='empty'||v?.state==='ok'&&v.kind==='navigation'?v.nodes:v?.state==='ok'&&v.kind==='aggregate'?v.navigationNodes??[]:[];
  const aggregateNodes=v?.state==='ok'&&v.kind==='aggregate'?v.nodes.filter(n=>!v.navigationNodes?.some(x=>x.code===n.code)):[];
  const coverage=v?.state==='ok'&&v.kind==='aggregate'
    ?countIndustryValues(v.nodes.map(n=>v.cells.find(c=>c.code===n.code&&c.metric===v.metric&&c.periodEnd===v.periodEnds.at(-1)))):0;
  return (
    <SourceDrawerProvider>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-5" data-page="industries-list">
        <div className="text-xs text-text-dim"><Link href="/intel">{t('page.breadcrumbResearch')}</Link> / {t('page.breadcrumbIndustries')}</div>
        <PageHeader title={t('page.title')} scope={t(q.scheme==='sic'?'page.scopeSic':'page.scopeSw')} legend={false}
          freshness={{asOf:header?.factsAsOf,status:v&&'freshness' in v?v.freshness:'missing'}}
          scopeSwitch={<SchemeSwitch access={access} path={INDUSTRIES_PATH} search={search} scheme={q.scheme} swPublic={swPublic} />} />
        {!header&&<SchemeLevelSwitch path={INDUSTRIES_PATH} search={search} scheme={q.scheme} level={q.level}/>}
        {load.error&&(
          <StateNotice kind="error" body={load.staleAt?t('states.error.body',{at:load.staleAt.replace('T',' ').slice(0,16)}):t('states.error.bodyNoCache')}>
            <Link href={hrefWith(INDUSTRIES_PATH,search,{})}>{t('states.error.retry')}</Link>
          </StateNotice>
        )}
        {load.preview&&v&&v.state!=='unlicensed'&&<StateNotice kind="adminPreview" values={{dataset:v.datasetKey}} />}
        {v?.state==='unlicensed'&&(
          <StateNotice kind="unlicensed" values={{scheme:t(`schemes.${q.scheme}`)}}>
            <Link href={hrefWith(INDUSTRIES_PATH,{},{scheme:'sic'})}>{t('states.unlicensed.switchToSic')}</Link>
            <a href="#industry-sources">{t('states.unlicensed.learnMore')} →</a>
          </StateNotice>
        )}
        {v?.state==='empty'&&(<><RunHeaderBar header={null} freshness={v.freshness} /><StateNotice kind="empty" /></>)}
        {(navigationNodes.length>0||v?.state==='ok'&&v.kind==='navigation')&&(
          <section className="card-base" aria-label={t(`schemes.${q.scheme}`)}>
            {q.scheme==='sic'&&<div className="mb-3 flex flex-wrap items-center gap-2"><StateNotice kind="currentOnly" /></div>}
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-text-dim"><th className="py-1.5 font-normal">{t(`schemes.${q.scheme}`)}</th><th className="py-1.5 font-normal">{t('table.industry')}</th><th className="py-1.5 text-right font-normal">{t('detail.members')}</th><th className="py-1.5 font-normal" /></tr></thead>
              <tbody>
                {navigationNodes.map(n=>(
                  <tr key={n.code} className="border-t border-border">
                    <td className="py-1.5 font-mono tabular-nums">{n.code}</td>
                    <td className="py-1.5"><Link href={industryPath(q.scheme,n.code)} className="text-text hover:text-accent">{nodeName(n,locale)}</Link></td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{'members' in n&&typeof n.members==='number'?n.members:'—'}</td>
                    <td className="py-1.5 text-right"><Link href={constituentsPath(q.scheme,n.code)} className="text-xs">{t('detail.viewConstituents')} →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {v?.state==='ok'&&v.kind==='aggregate'&&(
          <>
            <RunHeaderBar methodsHref="#industry-methods" header={v.header} freshness={v.freshness} extra={`${t('header.grid',{codes:v.nodes.length,periods:v.periodEnds.length})} · ${t('header.coverage',{n:coverage,total:v.nodes.length})}`} />
            {v.freshness==='stale'&&<StateNotice kind="stale" values={{date:v.header.factsAsOf,activatedAt:v.header.activatedAt?v.header.activatedAt.replace('T',' ').slice(0,16):'—',generation:v.header.generation}} />}
            {v.header.historyClass==='reconstruction'&&<StateNotice kind="reconstruction" body={t(q.scheme==='sic'?'states.reconstruction.bodySic':'states.reconstruction.bodySw',{date:v.header.membershipOn??v.header.factsAsOf})} />}
            <div className="flex flex-wrap items-center gap-2">
              <SchemeLevelSwitch path={INDUSTRIES_PATH} search={search} scheme={q.scheme} level={q.level} />
              <LinkMenu label={t('controls.metric')} current={q.metric} options={metricsForDisplay(q.scheme).map(m=>({value:m,label:t(`metrics.${m}`),href:hrefWith(INDUSTRIES_PATH,search,{metric:m,duration:undefined})}))} />
              <LinkMenu label={t('controls.basis')} current={q.duration} options={durationsForScheme(q.scheme,q.metric).map(d=>({value:d,label:t(`durations.${d}`),href:hrefWith(INDUSTRIES_PATH,search,{duration:d})}))} />
              <div className="ml-auto"><LinkSegment label={t('controls.view')} current={mode} options={[
                {value:'heatmap',label:t('controls.heatmap'),href:hrefWith(INDUSTRIES_PATH,search,{view:undefined})},
                {value:'table',label:t('controls.table'),href:hrefWith(INDUSTRIES_PATH,search,{view:'table'})},
              ]} /></div>
            </div>
            {mode==='heatmap'
              ?<Heatmap scheme={q.scheme} nodes={aggregateNodes} periodEnds={v.periodEnds} cells={v.cells} metric={v.metric} header={v.header} preview={v.preview} tableHref={hrefWith(INDUSTRIES_PATH,search,{view:'table'})} />
              :<ListTable scheme={q.scheme} nodes={aggregateNodes} periodEnds={v.periodEnds} cells={v.cells} companion={v.companion} metric={v.metric} header={v.header} preview={v.preview} />}
            <ValuationSnapshot scheme={q.scheme} nodes={aggregateNodes} block={v.valuation} preview={v.preview} title="title" />
            <section className="card-base" aria-label={t('judgments.title')}>
              <div className="mb-2 flex items-center gap-2"><h2 className="text-lg font-semibold">{t('judgments.title')}</h2><span className="rounded-[4px] border border-border px-1.5 text-xs text-text-dim">F4</span><span className="ml-auto text-xs text-text-dim">{t('judgments.methodsLink')}</span></div>
              <StateNotice kind="noJudgment"><span className="text-text-dim">{t('judgments.scope',{scheme:t(`schemes.${q.scheme}`),level:t(`levels.${q.level}`)})}</span></StateNotice>
            </section>
          </>
        )}
        <details id="industry-methods" className="card-base">
          <summary className="cursor-pointer text-sm font-semibold">{t('detail.methods')}</summary>
          <p className="mt-2 text-sm text-text-dim">{t(q.scheme==='sic'?'detail.schemeSourceSic':'detail.schemeSourceSw')}</p>
          {header&&<dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
            <dt>{t('drawer.method')}</dt><dd className="break-all font-mono">{header.methodVersion}</dd>
            <dt>{t('detail.configHash')}</dt><dd className="break-all font-mono">{header.configHash}</dd>
            <dt>{t('detail.formulaVersion')}</dt><dd className="break-all font-mono">{header.formulaVersion}</dd>
            <dt>{t('detail.codeVersion')}</dt><dd className="break-all font-mono">{header.codeVersion}</dd>
          </dl>}
        </details>
        <div id="industry-sources"><ResearchFooter sources={SOURCES[q.scheme].map(s=>({publisher:t(`sources.${s}`)}))} methodsHref="#industry-methods" /></div>
      </div>
    </SourceDrawerProvider>
  );
}
