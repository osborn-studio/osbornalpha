import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {createClient} from '@supabase/supabase-js';
import {addDaysIso} from '../../src/lib/judgments/time';
import type {DayDigest,Leaf,LedgerRow} from '../../src/lib/judgments/track-record/types';
import {verifyLedger} from '../../src/lib/judgments/track-record/verify';

async function readUrl(url:string){
 const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw new Error('HTTP '+res.status);
 return res.text();
}

async function readAnchor(path:string):Promise<DayDigest[]>{
 const text=/^https?:\/\//i.test(path)?await readUrl(path):await readFile(path,'utf8');
 return text.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
}

async function main(){
 const {values}=parseArgs({options:{
  base:{type:'string',default:'https://www.osbornalpha.com'},from:{type:'string'},to:{type:'string'},
  anchor:{type:'string'},'supabase-url':{type:'string'},'anon-key':{type:'string'},
 }});
 const {from,to,anchor}=values;
 for(const date of [from,to])if(date!==undefined)addDaysIso(date,0);
 if(from&&to&&from>to)throw new Error('Invalid range');
 const url=values['supabase-url']??process.env.NEXT_PUBLIC_SUPABASE_URL;
 const anon=values['anon-key']??process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 const db=url&&anon?createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}):null;
 const api=new URL('/api/track-record/digests',values.base).href;
 const days:DayDigest[]=[];
 const report=await verifyLedger({
  async digests(){
   for(;;){
    const after=days.at(-1)?.day;
    const {digests}=JSON.parse(await readUrl(api+(after?'?after='+after:'')));
    if(!Array.isArray(digests))throw new Error('Invalid list');
    for(const row of digests)addDaysIso(row.day,0);
    days.push(...digests);
    if(digests.length<400)return days;
    if(after&&days.at(-1)!.day<=after)throw new Error('Invalid cursor');
   }
  },
  async leaves(day):Promise<Leaf[]>{
   const {digest,leaves}=JSON.parse(await readUrl(api+'/'+day));
   if(!Array.isArray(leaves)||!isDeepStrictEqual(digest,days.find(d=>d.day===day)))throw new Error('Invalid day');
   return leaves;
  },
  async publicRows(day){
   const rows:LedgerRow[]=[];
   if(!db)return rows;
   for(;;){
    const {data,error}=await db.rpc('judgment_ledger_rows',{p_day:day})
     .order('kind').order('row_id').range(rows.length,rows.length+499);
    if(error)throw error;
    rows.push(...data);
    if(data.length<500)return rows;
   }
  },
  anchored:anchor?()=>readAnchor(anchor):undefined,
 },{from,to});
 console.log(JSON.stringify(db?report:{...report,hidden_rows:null,
  note:'未配置匿名接口，跳过逐行核对 / Public row checks skipped: anonymous API not configured'},null,2));
 if(!report.ok)process.exitCode=1;
}

main().catch(()=>{console.error('无法读取存证，请检查参数与数据源 / Cannot read ledger. Check arguments and sources.');process.exitCode=2;});
