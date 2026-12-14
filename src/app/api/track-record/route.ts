import {trackRecordEnabled} from '@/lib/judgments/track-record/flag';
import {enumParam,ParamError,readParams} from '@/lib/judgments/route-utils';
import {buildPayload} from '@/lib/judgments/track-record/payload';
import {trackRecordReads,type TrackRecordReads} from '@/lib/judgments/track-record/reads';
import {publicRecord} from '@/lib/judgments/track-record/responses';
import {summarize} from '@/lib/judgments/track-record/summary';
import {buildUnits} from '@/lib/judgments/track-record/units';

export const dynamic='force-dynamic';

async function ledgerRange(reads:TrackRecordReads){
 const limit=400;
 let page=await reads.digests(null,limit);
 const first_day=page[0]?.day??null;
 let latest=page.at(-1)??null;
 while(latest&&page.length===limit){
  page=await reads.digests(latest.day,limit);
  latest=page.at(-1)??latest;
 }
 return {first_day,latest};
}

export async function GET(req:Request){
 return publicRecord(trackRecordEnabled(),async()=>{
  const params=readParams(new URL(req.url),['subject','year']);
  const subject=enumParam(params,'subject',['CN','US'])??null;
  const year=params.get('year')??null;
  if(year!==null&&!/^[1-9]\d{3}$/.test(year))throw new ParamError('year');
  const reads=trackRecordReads(),now=new Date().toISOString();
  const [judgments,settlements,hidden,calibration,ledger]=await Promise.all([
   reads.judgments(),reads.settlements(),reads.hiddenMethods(),reads.calibration(),ledgerRange(reads),
  ]);
  const units=buildUnits(judgments,settlements,now);
  return buildPayload({units,groups:summarize(units.units),hidden,calibration,ledger,now,filter:{subject,year}});
 });
}
