import {timingSafeEqual} from 'node:crypto';
import {NextResponse} from 'next/server';
import {resolveCodeVersion} from '@/lib/judgments/deps';
import {trackRecordEnabled} from '@/lib/judgments/track-record/flag';
import {ledgerDb} from '@/lib/judgments/track-record/ledger-db';
import {disabledReceipt,runLedger} from '@/lib/judgments/track-record/ledger-job';

export const dynamic='force-dynamic';
export const maxDuration=300;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});

function authorized(auth:string|null,secret:string):boolean{
 const expected=Buffer.from(`Bearer ${secret}`),actual=Buffer.from(auth??'');
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}

async function run(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||!authorized(request.headers.get('authorization'),secret))return json({error:{code:'unauthorized'}},401);
 const previewRaw=new URL(request.url).searchParams.getAll('preview');
 if(previewRaw.length>1||(previewRaw.length===1&&previewRaw[0]!=='1'))return json({error:{code:'invalid_parameter:preview'}},400);
 const enabled=trackRecordEnabled();
 if(!enabled)return json(disabledReceipt());
 const preview=previewRaw.length===1;
 const codeVersion=resolveCodeVersion({allowGit:false})??(preview?'preview':null);
 if(!codeVersion)return json({error:{code:'code_version_unavailable'}},503);
 try{
  const receipt=await runLedger(ledgerDb(codeVersion),{enabled,preview});
  return json(receipt,receipt.status==='error'?500:200);
 }catch{return json({error:{code:'ledger_failed'}},500);}
}

export async function GET(request:Request){return run(request);}
export async function POST(request:Request){return run(request);}
