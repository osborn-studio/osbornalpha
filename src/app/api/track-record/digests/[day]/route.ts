import {ledgerEnabled} from '@/lib/judgments/track-record/flag';
import {dateParam,ParamError} from '@/lib/judgments/route-utils';
import {trackRecordReads} from '@/lib/judgments/track-record/reads';
import {publicRecord} from '@/lib/judgments/track-record/responses';

export const dynamic='force-dynamic';

export async function GET(_req:Request,{params}:{params:Promise<{day:string}>}){
 return publicRecord(ledgerEnabled(),async()=>{
  const {day}=await params;
  dateParam(new Map([['day',day]]),'day');
  if(day.startsWith('0000-'))throw new ParamError('day');
  const result=await trackRecordReads().digestWithLeaves(day);
  if(!result)return null;
  result.leaves.sort((a,b)=>a.kind.localeCompare(b.kind)||a.row_id.localeCompare(b.row_id));
  return result;
 });
}
