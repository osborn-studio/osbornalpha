import type {Ask} from './two-readings';

type Sleep=(ms:number)=>Promise<void>;
const sleep:Sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function safeMessage(message:string){
 // Never echo CLI arguments, environment dumps, or credential-bearing fields.
 return message.split(/[\r\n]|\b(?:authorization|bearer|basic|[\w-]*(?:api[ _-]?key|token|secret|password|credential[s]?|cookie)|sk-[\w-]+)\b|https?:\/\//i,1)[0]
  .replace(/[\w+/=-]{32,}/g,'[redacted]').trim().slice(0,300)||'MiniMax request failed';
}

function providerError(body:string){
 let parsed;
 try{parsed=JSON.parse(body);}catch{return;}
 if(!parsed||typeof parsed!=='object'||!Object.hasOwn(parsed,'error'))return;
 const error=parsed.error;
 const message=typeof error==='string'?error:error?.message??parsed.message;
 const code=error?.status??error?.code??parsed.status;
 return new Error(safeMessage((typeof code==='number'||/^\d{3}$/.test(code)?code+' ':'')+
  (typeof message==='string'?message:'MiniMax error response')));
}

export function cliAnswer(stdout:string,stderr:string,status:number|null,error?:NodeJS.ErrnoException){
 const failure=providerError(stdout)??providerError(stderr);
 if(failure)throw failure;
 if(error)throw Error(error.code==='ETIMEDOUT'?'MiniMax timeout':'MiniMax CLI failed ('+(error.code??'unknown')+')');
 if(status!==0)throw Error(safeMessage(stderr.trim()||stdout.trim()||'Empty output from MiniMax CLI'));
 if(!stdout.trim())throw Error(safeMessage('Empty output from MiniMax CLI '+stderr.trim()));
 return stdout;
}

export function retryDelay(attempt:number,message:string){
 if(attempt>=6||!/(?:\b(?:429|5\d\d)\b|overloaded|timed?\s*out|ETIMEDOUT|empty output)/i.test(message))return null;
 return Math.min(60000,5000*2**(attempt-1));
}

export function withRetries(ask:Ask,wait:Sleep=sleep):Ask{
 return async text=>{
  for(let attempt=1;;attempt++){
   try{
    const body=await ask(text);
    return cliAnswer(body,'',0);
   }catch(error){
    const message=safeMessage(error instanceof Error?error.message:String(error));
    const delay=retryDelay(attempt,message);
    if(delay===null)throw Error(message);
    await wait(delay);
   }
  }
 };
}

// One pacer shared by the sequential batch, including retries and filing boundaries.
export function paced(ask:Ask,wait:Sleep=sleep,now=()=>performance.now()):Ask{
 let next=0;
 return async text=>{
  const remaining=next-now();
  if(remaining>0)await wait(Math.ceil(remaining));
  next=now()+1500;
  return ask(text);
 };
}

export const skipReading=(exists:boolean,force:boolean,dryRun:boolean)=>exists&&!force&&!dryRun;
