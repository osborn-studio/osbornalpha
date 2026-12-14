import {ledgerEnabled} from '@/lib/judgments/track-record/flag';
import {dateParam,intParam,ParamError,readParams} from '@/lib/judgments/route-utils';
import {trackRecordReads} from '@/lib/judgments/track-record/reads';
import {publicRecord} from '@/lib/judgments/track-record/responses';

export const dynamic='force-dynamic';

export async function GET(req:Request){
 return publicRecord(ledgerEnabled(),async()=>{
  const params=readParams(new URL(req.url),['after','limit']);
  const after=dateParam(params,'after')??null,limit=intParam(params,'limit',400,400);
  if(after?.startsWith('0000-'))throw new ParamError('after');
  const digests=await trackRecordReads().digests(after,limit);
  return {digests:digests.sort((a,b)=>a.day.localeCompare(b.day))};
 });
}
