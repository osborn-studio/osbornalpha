// Run A, B, then merge with the same <ticker> <accession> or --batch filings.json
// and optional --cache /external/directory. Only A contacts SEC.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {isDate} from '../../src/lib/facts/classify';
import {admitSec,secGet,secPacer} from '../../src/lib/sources/sec-transport';
import {readA,type Filing,type Results,type Source} from '../../src/lib/evals/gold/two-readings';

export type Request=Pick<Filing,'ticker'|'accession'>&Partial<Filing>;
export type Output={source:Source;results:Results};
export const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
export const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
export function save(path:string,data:Output){
 const needs_human=Object.keys(data.results).filter(k=>!data.results[k]);
 writeFileSync(path,JSON.stringify({...data,needs_human},null,1)+'\n');
}
export const prefix=(cache:string,f:Request)=>join(cache,f.ticker+'-'+f.accession);
export const main=(url:string)=>resolve(process.argv[1])===fileURLToPath(url);

export function options(){
 const {values,positionals}=parseArgs({allowPositionals:true,options:{batch:{type:'string'},cache:{type:'string'},model:{type:'string'}}});
 const [ticker,accession]=positionals;
 if(positionals.length!==(values.batch?0:2))throw Error('Expected <ticker> <accession> or --batch filings.json');
 const list:Request[]=values.batch?json(values.batch):[{ticker,accession}];
 if(!Array.isArray(list)||!list.length)throw Error('Expected nonempty filing list');
 const filings=list.map(f=>{
  if(typeof f.ticker!=='string'||!/^[a-z0-9.-]{1,16}$/i.test(f.ticker)||typeof f.accession!=='string'||!/^\d{10}-\d{2}-\d{6}$/.test(f.accession))throw Error('Invalid ticker or accession');
  const base={ticker:f.ticker.toUpperCase(),accession:f.accession};
  if(!values.batch)return base;
  if(!/^\d{1,10}$/.test(String(f.cik))||!Number(f.cik)||!isDate(f.fiscal_year_end))throw Error('Invalid CIK or fiscal_year_end');
  return {...base,cik:String(Number(f.cik)),fiscal_year_end:f.fiscal_year_end};
 });
 const dir=resolve(values.cache??join(tmpdir(),'gold-us-annual-v1'));
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 const outside=(path:string)=>{if(path===repo||path.startsWith(repo+sep))throw Error('Choose a cache outside the repository');};
 outside(dir);mkdirSync(dir,{recursive:true,mode:0o700});
 const cache=realpathSync(dir);outside(cache);
 return {filings,cache,model:values.model};
}
export function cached(base:string,f:Request,side:'a'|'b'):Output{
 const output:Output=json(base+'.'+side+'.json');
 for(const [key,value] of Object.entries(f))if(output.source[key as keyof Filing]!==value)throw Error('Cached filing mismatch');
 return output;
}

async function get(url:string){
 await admitSec(secPacer,{minIntervalMs:210});
 const res=await secGet(url,{userAgent:process.env.EDGAR_USER_AGENT?.trim()||'Public filing research annual statements/1.0',
  redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!res.ok)throw Error(`SEC ${res.status} for ${url}`);
 return Buffer.from(await res.arrayBuffer());
}
async function primary(f:Request){
 let cik=f.cik;
 if(!cik){
  const companies:Record<string,{ticker:string;cik_str:number}>=JSON.parse((await get('https://www.sec.gov/files/company_tickers.json')).toString());
  cik=Object.values(companies).find(c=>c.ticker===f.ticker)?.cik_str.toString();
  if(!cik)throw Error('Unknown SEC ticker');
 }
 const data=JSON.parse((await get('https://data.sec.gov/submissions/CIK'+cik.padStart(10,'0')+'.json')).toString());
 const recent=data.filings.recent,i=recent.accessionNumber.indexOf(f.accession);
 if(!data.tickers.includes(f.ticker)||i<0||recent.form[i]!=='10-K')throw Error('Expected matching recent 10-K');
 const end=recent.reportDate[i],name=recent.primaryDocument[i];
 if(!isDate(end)||(f.fiscal_year_end&&end!==f.fiscal_year_end)||!/^[\w.-]+\.html?$/i.test(name))throw Error('Invalid primary document or fiscal year end');
 const url=`https://www.sec.gov/Archives/edgar/data/${cik}/${f.accession.replaceAll('-','')}/${name}`;
 const bytes=await get(url);
 return {bytes,source:{...f,cik,fiscal_year_end:end,url,sha256:digest(bytes)}};
}
async function run(){
 const {filings,cache}=options();
 for(const f of filings){
  const base=prefix(cache,f);
  let source:Source,bytes:Buffer;
  if(existsSync(base+'.a.json')){
   source=cached(base,f,'a').source;bytes=readFileSync(base+'.htm');
   if(digest(bytes)!==source.sha256)throw Error('Cached document mismatch');
  }else{
   ({source,bytes}=await primary(f));
   writeFileSync(base+'.htm',bytes);
  }
  save(base+'.a.json',{source,results:readA(bytes.toString(),source)});
  console.log(base+'.a.json');
 }
}
if(main(import.meta.url))run().catch(e=>{console.error(e);process.exitCode=1;});
