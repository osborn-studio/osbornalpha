// src/lib/dq/datasets.ts
// Typed dataset registry (spec 3 §6.3; plan 3 contract C1). Producers use the owner constant or
// DATASETS (datasets.test.ts scans the source tree for stray literals). DQ_DATASET_INVENTORY lists
// every dataset with its producer and cadence: the /admin/dq dataset dropdown shows all of them,
// including ones that have not run yet (it creates no freshness rows), and producers read their
// cadence from inventoryEntry.
import type {SourceId} from '../sources/catalog';
import type {ListedSource} from '../documents/types';
import type {SwLevel} from '../industry/vendor/sw2021-tree';
import type {Scheme} from '../industry/types';
import type {Market} from '../facts/types';
import type {Cadence} from './freshness';
import {RECONCILE_PAIR_IDS,type ReconcilePairId} from './reconcile/types';

export const DATASETS={
 digest:'dq.digest',
 macro:{fred:'macro.fred',akshare:'macro.akshare'},
 judgments:{quarantine:'judgments',settle:'judgments.settle',calibrate:'judgments.calibrate',
  produce:<M extends string>(methodology:M)=>`judgments.produce.${methodology}` as const},
 industry:{aggregate:(s:Scheme)=>`industry.agg.${s}` as const,memberships:(s:Scheme)=>`industry.${s}.memberships` as const,
  classifications:(s:Scheme)=>`industry.${s}.classifications` as const,swSource:'industry.sw2021.source',marks:'industry.marks',official:'industry.official'},
 gildata:{memberships:'vendor.gildata.industry.members.sw2021',financials:'vendor.gildata.industry.fin.sw2021'},
 universe:{csi300:'universe.csi300',star50:'universe.star50'},
 issuers:{aStock:'issuers.a_stock',targeted:'issuers.a_stock.targeted'},
 hkFacts:'facts.hk',
 documents:{sync:(s:ListedSource)=>`documents.${s}` as const,upload:'documents.upload',extract:'documents.extract',candidates:'documents.candidates'},
 brokerResearch:'broker_research',
 // TOPICS ↓
 topics:{replay:'topics.replay'},
 // TOPICS ↑
 // COMPANY
 company:{events:'company.events'},
 entities:{sec:'entities.sec',researchLink:'entities.research-link',identifiers:'entities.identifiers',cninfo:'entities.cninfo',ahLink:'entities.ah-link',windows:'entities.windows',submissions:'entities.sec-submissions'},
 facts:(m:Market)=>(m==='US'?'facts.us':'facts.cn') as 'facts.us'|'facts.cn',   // landed sync.ts identifiers (spec T4)
 acceptance:'facts.acceptance',
 filerCategories:'dq.filer-categories',
 reconcile:(p:ReconcilePairId)=>`reconcile.${p}` as const,
 calendar:(m:Market)=>(m==='US'?'dq.calendar.us':'dq.calendar.cn') as 'dq.calendar.us'|'dq.calendar.cn',
} as const;
export function vendorFreshnessName(kind:keyof typeof DATASETS.gildata,level:SwLevel){
 const base=DATASETS.gildata[kind];
 return level===1?base:`${base}.l${level}`;
}
export type DatasetKind='periodic'|'event'|'one_off';
type Periodic=Exclude<Cadence,'event'>;
export interface DatasetPolicy{
 notStarted?:string;
 dataset:string;
 kind:DatasetKind;
 cadence:Periodic|null;
 maxAgeDays:number|null;
 reviewBy:string|null;
 enabledBy:string|null;
 scheduled:boolean;
 cronPath:string|null;
 singleHost:boolean;
}
export interface DatasetEntry{
 policy:DatasetPolicy;
 dataset:string;
 producer:string;
 cadence:Cadence;
 source:SourceId|readonly SourceId[]|'derived'|'internal';
 derivedFrom?:readonly string[];
}

const MARKETS:readonly Market[]=['US','CN'];
/** The four cycle pairs use the weekly reconcile runner; the other three are recorded inline by their producers. */
const RECONCILE_PRODUCERS:Record<ReconcilePairId,Pick<DatasetEntry,'producer'|'cadence'|'derivedFrom'>&Pick<DatasetPolicy,'notStarted'>>={
 'us.companyfacts_vs_ixbrl':{producer:'reconcile',cadence:'weekly',derivedFrom:[DATASETS.facts('US')]},
 'cn.tushare_vs_cninfo_pdf_gold':{notStarted:'The CN Tushare comparison with CNInfo PDF gold data has no scheduled cycle.',producer:'reconcile',cadence:'weekly',derivedFrom:[DATASETS.facts('CN')]},
 'us.companyfacts_vs_gold':{notStarted:'The US Companyfacts comparison with gold data has no scheduled cycle.',producer:'reconcile',cadence:'weekly',derivedFrom:[DATASETS.facts('US')]},
 'facts.lineage_same_day':{producer:'reconcile',cadence:'weekly',derivedFrom:[DATASETS.facts('US'),DATASETS.facts('CN')]},
 'sec.filing_date_vs_submissions':{producer:'enrich-acceptance',cadence:'event',derivedFrom:[DATASETS.acceptance,DATASETS.entities.submissions]},
 'sec.filer_category':{producer:'filer-categories',cadence:'event',derivedFrom:[DATASETS.filerCategories]},
 'entities.isin_hkex_vs_gleif':{producer:'fill-identifiers',cadence:'event',derivedFrom:[DATASETS.entities.identifiers]},
};

// Keep the producer-facing event cadence for the existing database contract.
type Registration=Pick<DatasetPolicy,'notStarted'>&Omit<DatasetEntry,'policy'>&{cron?:string;scheduled?:boolean;enabledBy?:string;oneOff?:boolean;singleHost?:boolean;maxAgeDays?:number};
const MAX_AGE:Record<Periodic,number>={daily:3,weekly:9,monthly:34,quarterly:95};
function register({notStarted,cron,scheduled=false,enabledBy,oneOff=false,singleHost=false,maxAgeDays,...entry}:Registration):DatasetEntry{
 const cadence=entry.cadence==='event'?null:entry.cadence;
 return {...entry,policy:{notStarted,dataset:entry.dataset,kind:cadence?'periodic':oneOff?'one_off':'event',cadence,
  maxAgeDays:cadence?maxAgeDays??MAX_AGE[cadence]:oneOff?null:35,reviewBy:oneOff?'2027-03-31':null,
  enabledBy:enabledBy??null,scheduled,cronPath:cron?'/api/cron/'+cron:null,singleHost}};
}
// The foreign research switch is a database setting, not the LLM or F3 adapter flags.
export const BROKER_PUBLIC_FLAG='broker_research_settings.public_enabled';
const registrations:Registration[]=[
 {dataset:DATASETS.digest,cron:'dq-digest',scheduled:true,producer:'dq-digest',cadence:'daily',source:'internal'},
 // TOPICS ↓
 {dataset:DATASETS.topics.replay,cron:'topic-verify',enabledBy:'TOPICS_ENABLED',producer:'topic-verify',cadence:'weekly',source:'derived'},
 // TOPICS ↑
 // COMPANY
 {dataset:DATASETS.company.events,cron:'company-digest',scheduled:true,producer:'company-digest',cadence:'daily',source:'derived'},
 {dataset:DATASETS.entities.sec,producer:'sec-company-tickers',cadence:'event',source:'sec'},
 {dataset:DATASETS.entities.researchLink,producer:'research-entity-link',cadence:'event',source:'derived'},
 {dataset:DATASETS.entities.identifiers,oneOff:true,producer:'fill-identifiers',cadence:'event',source:['openfigi','gleif','hkex']},
 {dataset:DATASETS.entities.cninfo,oneOff:true,producer:'fill-cninfo-org-id',cadence:'event',source:'cninfo'},
 {dataset:DATASETS.entities.ahLink,oneOff:true,producer:'link-ah',cadence:'event',source:['openfigi','gleif','hkex']},
 {dataset:DATASETS.entities.windows,oneOff:true,producer:'backfill-windows',cadence:'event',source:'derived'},
 {dataset:DATASETS.entities.submissions,producer:'sec-submissions',cadence:'event',source:'sec'},
 ...MARKETS.map((m):Registration=>({dataset:DATASETS.facts(m),cron:`facts-sync?market=${m}`,scheduled:true,enabledBy:m==='CN'?'FACTS_CN_ENABLED':undefined,producer:'facts-sync',cadence:'daily',source:m==='US'?'sec':'tushare'})),
 {dataset:DATASETS.acceptance,producer:'enrich-acceptance',cadence:'daily',source:'sec'},
 {dataset:DATASETS.filerCategories,producer:'filer-categories',cadence:'event',source:'sec'},
 ...RECONCILE_PAIR_IDS.map((p):Registration=>({source:'derived',dataset:DATASETS.reconcile(p),
  cron:RECONCILE_PRODUCERS[p].producer==='reconcile'?`reconcile?pair=${p}`:p==='sec.filing_date_vs_submissions'?'facts-sync?market=US':undefined,
  scheduled:p==='us.companyfacts_vs_ixbrl'||p==='facts.lineage_same_day'||p==='sec.filing_date_vs_submissions',
  enabledBy:p.startsWith('cn.')?'FACTS_CN_ENABLED':undefined,oneOff:p==='entities.isin_hkex_vs_gleif',...RECONCILE_PRODUCERS[p]})),
 ...MARKETS.map((m):Registration=>({dataset:DATASETS.calendar(m),cron:`filing-calendar?market=${m}`,scheduled:true,maxAgeDays:m==='US'?5:3,producer:'filing-calendar',cadence:'daily',source:m==='US'?'sec':'tushare'})),
 {dataset:DATASETS.macro.fred,cron:'macro-sync',scheduled:true,producer:'ts-fred',cadence:'daily',source:'fred'},
 {dataset:DATASETS.macro.akshare,singleHost:true,producer:'py-akshare',cadence:'daily',source:'akshare'},
 {dataset:DATASETS.judgments.quarantine,cron:'judgments-settle',scheduled:true,producer:'ts-judgments',cadence:'event',source:'derived'},
 {dataset:DATASETS.judgments.settle,cron:'judgments-settle',scheduled:true,producer:'ts-judgments',cadence:'daily',source:'derived'},
 {dataset:DATASETS.judgments.produce('macro_regime'),cron:'judgments-settle',scheduled:true,producer:'ts-judgments',cadence:'event',source:'derived',derivedFrom:[DATASETS.macro.fred,DATASETS.macro.akshare]},
 {dataset:DATASETS.judgments.calibrate,cron:'judgments-calibrate',scheduled:true,producer:'ts-judgments',cadence:'event',source:'derived',derivedFrom:[DATASETS.judgments.settle]},
 ...Object.values(DATASETS.universe).map((dataset):Registration=>({dataset,cron:'industry-sync?job=memberships-index',scheduled:true,producer:'memberships-index',cadence:'monthly',source:'tushare'})),
 {dataset:DATASETS.issuers.aStock,cron:'industry-sync?job=load-a-share',producer:'load-a-share',cadence:'daily',source:['tushare','cninfo']},
 {dataset:DATASETS.issuers.targeted,producer:'load-a-share',cadence:'event',source:['tushare','cninfo']},
 {dataset:DATASETS.hkFacts,cron:'documents-candidates',producer:'documents-candidates',cadence:'event',source:'derived',derivedFrom:[DATASETS.documents.candidates]},
 {dataset:DATASETS.brokerResearch,cron:'broker-research-verify',enabledBy:BROKER_PUBLIC_FLAG,producer:'broker-research-verify',cadence:'daily',source:'internal'},
 {dataset:DATASETS.industry.aggregate('sw2021'),notStarted:'The SW 2021 aggregation job has no production schedule.',cron:'industry-sync?job=aggregate',producer:'industry-agg',cadence:'weekly',source:'derived',derivedFrom:[DATASETS.facts('CN'),DATASETS.industry.memberships('sw2021')]},
 {dataset:DATASETS.industry.memberships('sw2021'),notStarted:'SW 2021 membership resolution awaits the first scheduled memberships-sw run.',cron:'industry-sync?job=memberships-sw',producer:'industry-sw-resolve',cadence:'weekly',source:'derived',derivedFrom:[DATASETS.industry.swSource]},
 {dataset:DATASETS.industry.classifications('sw2021'),notStarted:'SW 2021 classification awaits the first scheduled memberships-sw run.',cron:'industry-sync?job=memberships-sw',producer:'industry-sw-classify',cadence:'weekly',source:'tushare'},
 {dataset:DATASETS.industry.aggregate('sic'),cron:'industry-sync?job=aggregate-sic',scheduled:true,producer:'industry-agg',cadence:'weekly',source:'derived',derivedFrom:[DATASETS.facts('US'),DATASETS.industry.memberships('sic')]},
 {dataset:DATASETS.industry.memberships('sic'),cron:'industry-sync?job=memberships-sic&limit=200',scheduled:true,producer:'industry-sic',cadence:'weekly',source:'sec'},
 {dataset:DATASETS.industry.classifications('sic'),cron:'industry-sync?job=memberships-sic&limit=200',scheduled:true,producer:'industry-sic-classify',cadence:'weekly',source:'sec'},
 {dataset:DATASETS.industry.swSource,notStarted:'The Tushare SW 2021 membership import has no production schedule.',cron:'industry-sync?job=memberships-sw',producer:'industry-sw-members',cadence:'weekly',source:'tushare'},
 {dataset:DATASETS.industry.marks,notStarted:'The industry marks job has no production schedule.',cron:'industry-sync?job=marks',producer:'industry-marks',cadence:'weekly',source:'tushare'},
 // Official revisions are quarantined by the RPC itself. There is no separate batch or freshness writer.
 {dataset:DATASETS.industry.official,notStarted:'The official industry valuation pipeline is deferred.',cron:'industry-sync?job=official',producer:'apply_observations',cadence:'event',source:'tushare'},
 ...(['memberships','financials'] as const).flatMap(kind=>([1,2,3] as const).map(level=>
  ({dataset:vendorFreshnessName(kind,level),cron:level===1?'industry-vendor-sync?job='+(kind==='memberships'?'gildata-memberships':'gildata-industry-financials'):undefined,
    producer:'industry-vendor-gildata',cadence:'weekly' as const,source:'gildata' as const}))),
 {dataset:DATASETS.documents.sync('edgar'),cron:'documents-sync?source=edgar',scheduled:true,enabledBy:'DOCUMENTS_SYNC_ENABLED',producer:'documents-sync',cadence:'daily',source:'sec'},
 {dataset:DATASETS.documents.sync('cninfo'),cron:'documents-sync?source=cninfo',scheduled:true,enabledBy:'DOCUMENTS_SYNC_ENABLED',producer:'documents-sync',cadence:'daily',source:'cninfo'},
 {dataset:DATASETS.documents.sync('hkexnews'),cron:'documents-sync?source=hkexnews',scheduled:true,enabledBy:'DOCUMENTS_SYNC_ENABLED',producer:'documents-sync',cadence:'daily',source:'hkexnews'},
 {dataset:DATASETS.documents.upload,notStarted:'Document ingestion from user uploads has no production caller.',producer:'documents-upload',cadence:'event',source:'internal'},
 {dataset:DATASETS.documents.extract,cron:'documents-extract',enabledBy:'DOCUMENTS_EXTRACT_ENABLED',producer:'documents-extract',cadence:'daily',source:'derived',derivedFrom:[DATASETS.documents.sync('edgar'),DATASETS.documents.sync('cninfo'),DATASETS.documents.sync('hkexnews'),DATASETS.documents.upload]},
 {dataset:DATASETS.documents.candidates,cron:'documents-candidates',enabledBy:'DOCUMENTS_CANDIDATES_ENABLED',producer:'documents-candidates',cadence:'daily',source:'derived',derivedFrom:[DATASETS.documents.extract]},
];
export const DQ_DATASET_INVENTORY:readonly DatasetEntry[]=registrations.map(register);
export const DQ_DATASET_NAMES:readonly string[]=DQ_DATASET_INVENTORY.map(e=>e.dataset);

/** The registry entry for `dataset`; throws unknown_dataset:<d> for anything not registered. */
export function inventoryEntry(dataset:string):DatasetEntry{
 const e=DQ_DATASET_INVENTORY.find(x=>x.dataset===dataset);
 if(!e)throw new Error(`unknown_dataset:${dataset}`);
 return e;
}
