// --model <id> or MMX_MODEL. mmx --quiet prints just the assistant text.
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readB,systemPrompt,type Ask} from '../../src/lib/evals/gold/two-readings';
import {cached,digest,main,options,prefix,save} from './gold-us-read-a';

function miniMax(model:string):Ask{
 return async text=>{
  const result=spawnSync('mmx',['text','chat','--quiet','--output','json','--model',model,'--system',systemPrompt,
   '--temperature','0.001','--messages-file','-'],{encoding:'utf8',timeout:180000,input:JSON.stringify([{role:'user',content:text}])});
  if(result.error||result.status!==0)throw Error('MiniMax CLI failed, check local configuration');
  return result.stdout;
 };
}
async function run(){
 const {filings,cache,model=process.env.MMX_MODEL}=options();
 if(!model?.trim())throw Error('Supply --model <id> or MMX_MODEL');
 for(const f of filings){
  const base=prefix(cache,f),{source}=cached(base,f,'a'),bytes=readFileSync(base+'.htm');
  if(digest(bytes)!==source.sha256)throw Error('Cached document mismatch');
  save(base+'.b.json',{source,results:await readB(bytes.toString(),source,model,miniMax(model))});
  console.log(base+'.b.json');
 }
}
if(main(import.meta.url))run().catch(e=>{console.error(e);process.exitCode=1;});
