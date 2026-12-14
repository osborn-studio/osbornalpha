// --model <id> or MMX_MODEL. mmx --quiet prints just the assistant text.
import {spawnSync} from 'node:child_process';
// --dry-run [--out DIR] writes the exact system and user messages without invoking mmx.
import {cliAnswer,paced,skipReading,withRetries} from '../../src/lib/evals/gold/model-call';
import {existsSync,writeFileSync} from 'node:fs';
import {buildPrompts,readB,systemPrompt,promptVersion,type Diagnostics,type Ask} from '../../src/lib/evals/gold/two-readings';
import {localDocument,main,options,prefix,save} from './gold-us-read-a';

function miniMax(model:string):Ask{
 return async text=>{
  const result=spawnSync('mmx',['text','chat','--quiet','--output','json','--model',model,'--system',systemPrompt,
   '--temperature','0.001','--messages-file','-'],{encoding:'utf8',timeout:180000,input:JSON.stringify([{role:'user',content:text}])});
  try{
   return cliAnswer(result.stdout??'',result.stderr??'',result.status,result.error);
  }catch(error){
   let message=error instanceof Error?error.message:'MiniMax CLI failed';
   for(const [key,value] of Object.entries(process.env)){
    if(value&&/key|token|secret|password|credential/i.test(key))message=message.replaceAll(value,'[redacted]');
   }
   throw Error(message);
  }
 };
}
async function run(){
 const {filings,cache,out,dryRun,force,model=process.env.MMX_MODEL}=options('b');
 const ask=model?.trim()?withRetries(paced(miniMax(model))):undefined;
 let done=0,skipped=0,failed=0,errors=0;
 for(const f of filings){
  try{
   const base=prefix(out,f),path=base+'.b.json';
   if(skipReading(existsSync(path),force,dryRun)){skipped++;continue;}
   const {source,bytes}=localDocument(prefix(cache,f),f,base);
   if(dryRun){
    writeFileSync(base+'.system.txt',systemPrompt);
    for(const {key,text} of buildPrompts(bytes.toString(),source)){
     const path=base+'.'+key+'.txt';
     writeFileSync(path,text);
     console.log(path);
    }
    continue;
   }
   if(!model||!ask)throw Error('Supply --model <id> or MMX_MODEL');
   const reasons:Record<string,'model_unavailable'>={};
   const diagnostics:Diagnostics={raw_answers:{},absent:[]};
   const results=await readB(bytes.toString(),source,model,ask,(prompt,error)=>{
    failed++;
    for(const {concept} of prompt.wanted)reasons[concept]='model_unavailable';
    console.warn(f.ticker,f.accession,prompt.key,error instanceof Error?error.message:'Model unavailable');
   },diagnostics);
   save(path,{source,results,needs_human_reasons:reasons,...diagnostics,model,prompt_version:promptVersion});
   done++;
   console.log(path);
  }catch(error){
   errors++;
   console.error(f.ticker,f.accession,error);
  }
 }
 if(!dryRun)console.log(`filings done: ${done}, skipped: ${skipped}, statements failed: ${failed}`);
 if(errors)process.exitCode=1;
}
if(main(import.meta.url))run().catch(e=>{console.error(e);process.exitCode=1;});
