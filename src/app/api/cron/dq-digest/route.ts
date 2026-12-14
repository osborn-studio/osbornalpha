import {supabaseTableClient} from '@/lib/db/table-client';
import {DATASETS,inventoryEntry} from '@/lib/dq/datasets';
import {buildDigest,unresolved,type DigestInput} from '@/lib/dq/digest';
import {recordAttempt,registryFreshness,type RunOutcome} from '@/lib/dq/freshness';
import {readRulers} from '@/lib/dq/rulers';
import {writeSnapshots} from '@/lib/dq/rulers/snapshot';
import {DAY} from '@/lib/dq/rulers/types';
import {authorizedCronRequest} from '@/lib/observability/cron-auth';
import {dispatchOperationalAlert} from '@/lib/observability/delivery';
import {getAdminSupabase} from '@/lib/supabase/admin';

export const dynamic='force-dynamic';
export const maxDuration=300;

export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret)return Response.json({error:'cron_unavailable'},{status:503});
 if(!authorizedCronRequest(request.headers.get('authorization'),secret))return Response.json({error:'unauthorized'},{status:401});
 const client=supabaseTableClient(getAdminSupabase()),now=new Date();
 const dateAgo=(days:number)=>new Date(now.getTime()-days*DAY).toISOString().slice(0,10);
 const date=dateAgo(0),{dataset,cadence}=inventoryEntry(DATASETS.digest);
 try{
  const readings=await readRulers(client,now);
  const freshness=readings.find(r=>r.ruler==='freshness');
  if(!freshness?.detail.by_dataset)throw new Error('freshness_unavailable');
  const today=freshness.detail.by_dataset as DigestInput['today'];
  const [previous]=await client.select('dq_ruler_snapshots',{snapshot_date:dateAgo(1),ruler:'freshness'});
  const detail=previous?.detail as {by_dataset?:DigestInput['today'];unresolved_since?:Record<string,string>}|undefined;
  const yesterday=detail?.by_dataset??null;
  const unresolvedSince:Record<string,string>={};
  for(const [key,status] of Object.entries(today)){
   if(!unresolved(status))continue;
   unresolvedSince[key]=yesterday?.[key]&&unresolved(yesterday[key])?detail?.unresolved_since?.[key]??dateAgo(1):date;
  }
  freshness.detail.unresolved_since=unresolvedSince;
  await writeSnapshots(readings,date,process.env.VERCEL_GIT_COMMIT_SHA??null,client);

  const lastWeek=now.getUTCDay()===1?await client.select('dq_ruler_snapshots',{snapshot_date:dateAgo(7)}):undefined;
  const attempts=Object.values(today).some(s=>s==='stale'||s==='error')?await registryFreshness(client,now):[];
  const adminUrl=new URL('/admin/dq',process.env.NEXT_PUBLIC_SITE_URL||request.url).href;
  const digest=buildDigest({today,yesterday,unresolvedSince,readings,date,adminUrl,
   attempts:Object.fromEntries(attempts.map(row=>[row.dataset,row])),lastWeek:lastWeek as DigestInput['lastWeek']});
  let sent=false;
  if(digest.send){
   try{
    const channels=await dispatchOperationalAlert({checkName:'dq_daily',subject:digest.subject,body:digest.body});
    const configured=Object.values(channels).filter(c=>c.skipped!=='not_configured');
    sent=configured.length>0&&configured.every(c=>c.ok===true);
   }catch{sent=false;}
  }
  const ok=!digest.send||sent;
  const outcome:RunOutcome=ok?{kind:'ok'}:{kind:'error',note:'delivery_failed'};
  await recordAttempt(client,dataset,{cadence,now,...outcome});
  return Response.json({ok,sent});
 }catch{
  await recordAttempt(client,dataset,{cadence,now,kind:'error',note:'digest_failed'});
  return Response.json({ok:false,sent:false},{status:500});
 }
}
