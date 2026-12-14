// Run A, B, then merge with the same <ticker> <accession> or --batch filings.json
// and optional --cache /external/directory. Only A contacts SEC.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {isDate} from '../../src/lib/facts/classify';
import {admitSec,secGet,secPacer} from '../../src/lib/sources/sec-transport';
import {readA,type Filing,type Results,type Source} from '../../src/lib/evals/gold/two-readings';

export type Request=Pick<Filing,'ticker'|'accession'>&Partial<Filing>;
export type Output={source:Source;results:Results;absent?:string[];raw_answers?:Record<string,string>;prompt_version?:string;model?:string;needs_human_reasons?:Record<string,'model_unavailable'>};
export const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
export const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
export function save(path:string,data:Output){
 const needs_human=Object.keys(data.results).filter(k=>!data.results[k]&&!data.absent?.includes(k));
 const temp=path+'.'+process.pid+'.tmp';
 writeFileSync(temp,JSON.stringify({...data,needs_human},null,1)+'\n');
 renameSync(temp,path);
}
export const prefix=(cache:string,f:Request)=>join(cache,f.ticker+'-'+f.accession);
export const main=(url:string)=>resolve(process.argv[1])===fileURLToPath(url);

export function options(side:'a'|'b'|'merge'='merge'){
 const {values,positionals}=parseArgs({allowPositionals:true,options:{batch:{type:'string'},cache:{type:'string'},model:{type:'string'},
  ...(side==='b'?{'dry-run':{type:'boolean' as const}}:{}),out:{type:'string'},help:{type:'boolean'},...(side!=='a'?{force:{type:'boolean' as const}}:{})}});
 if(values.help){
  const name=side==='merge'?'merge':'read-'+side;
  console.log('Usage: tsx scripts/evals/gold-us-'+name+'.ts (<ticker> <accession> | --batch filings.json) [--cache DIR] [--out DIR] [--help]');
  console.log('Batch JSON is an array of {ticker, accession, cik, fiscal_year_end}. Use directories outside the repository.');
  console.log('--cache holds HTML. --out holds readings A and B (defaults to cache).');
  if(side==='a')console.log('Fetch missing HTML from SEC and write .a.json readings.');
  if(side==='b')console.log('Use --model ID or MMX_MODEL. Existing .b.json files are skipped unless --force.\n--dry-run writes prompts only (default cache/prompts). Positional mode requires .a.json in --out or --cache.');
  if(side==='merge')console.log('Read both sidecars from --out and write gold and review lists. --force replaces existing gold.');
  process.exit(0);
 }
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
 const dryRun=!!values['dry-run'];
 const dirOut=resolve(typeof values.out==='string'?values.out:dryRun?join(cache,'prompts'):cache);
 outside(dirOut);mkdirSync(dirOut,{recursive:true,mode:0o700});
 const out=realpathSync(dirOut);outside(out);
 return {filings,cache,out,dryRun,force:!!values.force,model:values.model};
}
export function cached(base:string,f:Request,side:'a'|'b'):Output{
 const output:Output=json(base+'.'+side+'.json');
 for(const [key,value] of Object.entries(f))if(output.source[key as keyof Filing]!==value)throw Error('Cached filing mismatch');
 return output;
}

// A raw cache has no SEC filename. Use the accession index for provenance
// and bind both readings to the exact cached bytes by SHA-256.
export function localDocument(base:string,f:Request,readingBase=base){
 const bytes=readFileSync(base+'.htm');
 const sidecar=existsSync(readingBase+'.a.json')?readingBase:base;
 if(existsSync(sidecar+'.a.json')){
  const {source}=cached(sidecar,f,'a');
  if(digest(bytes)!==source.sha256)throw Error('Cached document mismatch');
  return {source,bytes};
 }
 const {cik,fiscal_year_end,accession}=f;
 if(!cik||!fiscal_year_end)throw Error('Supply the reading A .a.json in --out or --cache, or use --batch filings.json with cik and fiscal_year_end');
 const url=`https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-','')}/${accession}-index.html`;
 return {bytes,source:{...f,cik,fiscal_year_end,url,sha256:digest(bytes)}};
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
 const {filings,cache,out}=options('a');
 for(const f of filings){
  const base=prefix(cache,f);
  let source:Source,bytes:Buffer;
  if(existsSync(base+'.htm')||existsSync(prefix(out,f)+'.a.json')||existsSync(base+'.a.json')){
   ({source,bytes}=localDocument(base,f,prefix(out,f)));
  }else{
   ({source,bytes}=await primary(f));
   writeFileSync(base+'.htm',bytes);
  }
  const absent:string[]=[];
  const results=readA(bytes.toString(),source,absent);
  save(prefix(out,f)+'.a.json',{source,results,absent});
  console.log(prefix(out,f)+'.a.json');
 }
}
if(main(import.meta.url))run().catch(e=>{console.error(e);process.exitCode=1;});
