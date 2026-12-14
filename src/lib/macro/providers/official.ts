import {sha256Hex} from '../evidence';
import type {MacroDeps} from '../deps';
import type {AnySeriesDef} from '../display-catalog';
import type {EvidenceInput} from '../current-types';
import {collectableSeriesOf} from '../series-registry';

export const VERSION='macro-us-official/1';
export class OfficialError extends Error{}
export function windowOf(def:AnySeriesDef,today:string,year?:number){
 const y=year??Number(today.slice(0,4));
 const from=year?`${year}-01-01`:def.source?.adapter==='bls'?`${y-6}-01-01`:
  def.id==='US_FED_TARGET_D'?'2003-06-25':['treasury','nyfed'].includes(def.source!.adapter)?`${y}-01-01`:
  new Date(Date.parse(today+'T00:00:00Z')-400*86400000).toISOString().slice(0,10);
 const to=year&&year<Number(today.slice(0,4))?`${year}-12-31`:today;
 return {from,to};
}
// The first decision in the current table took effect on 25 June 2003.
// Each half retains its own source URL, bytes and HTML cell locator.
export function windowsOf(def:AnySeriesDef,today:string,year?:number){
 const w=windowOf(def,today,year);
 return def.id==='US_FED_TARGET_D'&&year===2003
  ?[{from:w.from,to:'2003-06-24'},{from:'2003-06-25',to:w.to}]:[w];
}
export function officialRequest(def:AnySeriesDef,from:string,to:string){
 const {adapter,seriesKey:key,fetchHost}=def.source!;
 const base='https://'+fetchHost;
 switch(adapter){
  case 'bls':return {url:base+'/publicAPI/v1/timeseries/data/',body:JSON.stringify({
   seriesid:collectableSeriesOf('bls').map(d=>d.source!.seriesKey),startyear:from.slice(0,4),endyear:to.slice(0,4),
  })};
  case 'treasury':return {url:base+'/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value='+from.slice(0,4)};
  case 'nyfed':return {url:base+'/api/rp/results/search.json?startDate='+from+'&endDate='+to};
  case 'eia':return {url:base+'/dnav/pet/hist/rwtcd.htm'};
  case 'federalreserve':{
   const release=key.split('/')[0].toLowerCase();
   return {url:base+(release==='fomc'?(to<'2003-06-25'?'/monetarypolicy/openmarket_archive.htm':'/monetarypolicy/openmarket.htm'):`/releases/${release}/data/FRB_${release}_xml.zip`)};
  }
  default:throw new OfficialError('invalid_source');
 }
}
// Per invocation. Share H.4.1, the FOMC table and the grouped keyless BLS POST,
// including rejected promises, so a quota response cannot trigger more calls.
export function officialFetcher(deps:MacroDeps,signal:AbortSignal,preview:boolean){
 const pending=new Map<string,Promise<EvidenceInput>>();
 async function request(def:AnySeriesDef,url:string,body?:string):Promise<EvidenceInput>{
  const {adapter,fetchHost}=def.source!;
  if(body&&!preview&&!await deps.reserveBls?.())throw new OfficialError('bls_rate_limit');
  for(let i=0;;i++){
   signal.throwIfAborted();
   const res=await deps.fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),redirect:'error',cache:'no-store',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body}:{})});
   if(!body&&res.status>=500&&i<3){await deps.sleep(1000*2**i);continue;}
   if(!res.ok)throw new OfficialError(res.status===429?'rate_limit':res.status>=500?'fetch_http_5xx':'fetch_http_4xx');
   if(res.url&&new URL(res.url).origin!=='https://'+fetchHost)throw new OfficialError('fetch_wrong_host');
   const bytes=new Uint8Array(await res.arrayBuffer());
   if(bytes.length>52428800)throw new OfficialError('oversize');
   return {adapter,fetchUrl:url,fetchHost,httpStatus:res.status,contentType:res.headers.get('content-type')??'text/plain',
    bytes,sha256:sha256Hex(bytes),fetchedAt:deps.now().toISOString(),toolVersions:{fetcher:VERSION,parser:VERSION,...(body?{request:body}:{})}};
  }
 }
 return (def:AnySeriesDef,from:string,to:string)=>{
  const {url,body}=officialRequest(def,from,to);
  const id=url+(body??'');
  if(!pending.has(id))pending.set(id,request(def,url,body));
  return pending.get(id)!;
 };
}
