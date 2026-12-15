import {describe,expect,it,vi} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {seriesAllowed} from '../audience';
import {seriesById,ALL_SERIES,collectableSeriesOf} from '../series-registry';
import {parseOfficial} from '../parsers/official';
import {officialFetcher,officialRequest,windowsOf} from './official';
import type {MacroDeps} from '../deps';
import {CATALOG_VERSION,MACRO_CATALOG} from '../current-catalog';
import {CATALOG_VERSION as oldVersion,MACRO_CATALOG as frozen} from '../catalog';

const def=(id:string)=>seriesById('US_'+id)!;
const parse=(id:string,data:string|Uint8Array,from='2024-01-01',to='2024-12-31')=>
 parseOfficial(def(id),typeof data==='string'?strToU8(data):data,from,to).map(p=>[p.periodEnd,p.valueText]);
describe('direct US sources',()=>{
 it('keeps frozen classifiers equivalent and all commercial placeholders unchanged',()=>{
  expect(oldVersion).toBe('macro-catalog/30bcaa2a33c5');
  expect(CATALOG_VERSION).toBe('macro-catalog/43b22c49f046');
  for(const [i,row] of MACRO_CATALOG.entries()){
   const old=frozen[i];
   expect(row.region==='US'&&row.status==='active'?{...row,source:old.source,definitionVersion:old.definitionVersion}:row).toEqual(old);
  }
  const us=ALL_SERIES.filter(d=>d.region==='US');
  expect(us.filter(d=>d.status!=='active')).toHaveLength(6);
  expect(collectableSeriesOf('fred_csv')).toEqual([]);
  expect(us.filter(d=>seriesAllowed(d.id,'anon'))).toHaveLength(19);
  for(const d of us){
   const restricted=d.status!=='active'||/WTI|RRPONTSYD/.test(d.id);
   expect(seriesAllowed(d.id,'signed_in'),d.id).toBe(!restricted);
   if(d.status!=='active')continue;
   expect(seriesAllowed(d.id,'admin')).toBe(true);
   expect(d.source?.attribution.en).toContain(d.source!.publisher.en);
   const parent=d.aliasOf??d.derive?.from;
   if(parent)expect(d.source).toEqual(seriesById(parent)?.source);
  }
 });
 it('selects exact Board series, including Wednesday level vs week average',()=>{
  const keys={WALCL_W:'RESPPMA_N.WW',WTREGEN_W:'RESPPLLDT_XAW_N.WW',FEDFUNDS_EFF_D:'RIFSPFF_N.D',DTWEXBGS_D:'JRXWTFB_N.B'};
  const xml=Object.values(keys).map((name,i)=>`<kf:Series SERIES_NAME="${name}"><kf:Obs OBS_VALUE="${i+1}.00" TIME_PERIOD="2024-02-07"/></kf:Series>`).join('');
  const bytes=zipSync({'Data.xml':strToU8(xml),'Structure.xml':strToU8('ignore')});
  for(const [i,id] of Object.keys(keys).entries())expect(parse(id,bytes)).toEqual([['2024-02-07',String(i+1)]]);
 });
 it('uses the correct archive across the 2003 boundary and stops the single target',()=>{
  const d=def('FED_TARGET_D');
  const urls=windowsOf(d,'2026-01-01',2003).map(w=>officialRequest(d,w.from,w.to).url);
  expect(urls[0]).toMatch(/openmarket_archive.htm$/);expect(urls[1]).toMatch(/openmarket.htm$/);
  const html='<h4>2008</h4><table><tr><td>December 16</td><td>...</td><td>...</td><td>0-0.25</td></tr><tr><td>October 29</td><td>...</td><td>50</td><td>1.00</td></tr></table>';
  expect(parse('FED_TARGET_D',html,'2008-12-15','2008-12-17')).toEqual([['2008-12-15','1']]);
  expect(parse('FED_TARGET_UPPER_D',html,'2008-12-15','2008-12-17')).toEqual([['2008-12-16','0.25'],['2008-12-17','0.25']]);
  expect(parse('FED_TARGET_LOWER_D',html,'2008-12-15','2008-12-16')).toEqual([['2008-12-16','0']]);
 });
 it('reads Treasury nominal ten-year yields, omits blanks and rejects invalid dates',()=>{
  const xml='<entry><d:NEW_DATE>2024-02-29T00:00:00</d:NEW_DATE><d:BC_2YEAR>9</d:BC_2YEAR><d:BC_10YEAR>4.20</d:BC_10YEAR></entry>';
  expect(parse('DGS10_D',xml)).toEqual([['2024-02-29','4.2']]);
  expect(()=>parse('DGS10_D',xml.replace('02-29','02-30'))).toThrow('invalid_date');
 });
 it('reads EIA weekday cells and groups only overnight Treasury reverse repo dollars',()=>{
  expect(parse('WTI_D','<table><tr><td>2024 Jan-29 to Feb- 2</td><td>12</td><td></td><td>-3</td><td>7</td></tr></table>')).toEqual([['2024-01-29','12'],['2024-01-31','-3'],['2024-02-01','7']]);
  const op={operationDate:'2024-05-02',operationType:'Reverse Repo',term:'Overnight',details:[{securityType:'Treasury',amtAccepted:1234567890},{securityType:'Agency',amtAccepted:1}]};
  expect(parse('RRPONTSYD_D',JSON.stringify({repo:{operations:[op,op,{...op,term:'Term'},{...op,operationType:'Repo'}]}}))).toEqual([['2024-05-02','2.46913578']]);
 });
 it('batches all BLS v1 series, handles annual rows and enforces a single budget reservation',async()=>{
  const defs=collectableSeriesOf('bls');
  const data=JSON.stringify({status:'REQUEST_SUCCEEDED',Results:[{series:defs.map(d=>({seriesID:d.source!.seriesKey,data:[{year:'2024',period:'M02',value:'2.10'},{year:'2024',period:'M13',value:'55'}]}))}]});
  const fetch=vi.fn(async (_url:string,_opts:RequestInit)=>new Response(data));
  const reserveBls=vi.fn(async()=>true);
  const deps={fetch,reserveBls,now:()=>new Date()} as unknown as MacroDeps;
  const get=officialFetcher(deps,new AbortController().signal,false);
  for(const d of defs){
   const e=await get(d,'2024-01-01','2024-12-31');
   expect(parseOfficial(d,e.bytes,'2024-01-01','2024-12-31')).toMatchObject([{periodEnd:'2024-02-29',valueText:'2.1'}]);
  }
  expect(fetch).toHaveBeenCalledOnce();expect(reserveBls).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe('https://api.bls.gov/publicAPI/v1/timeseries/data/');
  expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({seriesid:['CUSR0000SA0','LNS14000000','WPSFD4'],startyear:'2024',endyear:'2024'});
  reserveBls.mockResolvedValue(false);
  await expect(get(defs[0],'2023-01-01','2023-12-31')).rejects.toThrow('bls_rate_limit');
  expect(fetch).toHaveBeenCalledOnce();
 });
});
