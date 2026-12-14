import {DATASETS} from '@/lib/dq/datasets';
import {SNAPSHOT_BUCKET,snapshotPath} from '@/lib/facts/snapshot-store';
import {callRpc,supabaseTableClient} from '@/lib/db/table-client';
import {draft,listDispositions} from '@/lib/dq/disposition/rules';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {adminRequest} from './admin';

interface Sample{
 vendor_path?:string;original_url?:string|null;dataset:string;natural_key:string;
 payload?:{snapshot_sha256?:string;row?:{snapshot_sha256?:string}};
}
export const dynamic='force-dynamic';
export function GET(){
 return adminRequest(()=>listDispositions(supabaseTableClient(getAdminSupabase())));
}
export function POST(request:Request){
 return adminRequest(async actor=>{
  const rule=draft(await request.json()),admin=getAdminSupabase();
  const preview=await callRpc(supabaseTableClient(admin),'dq_preview_disposition',{p_rule:rule,p_actor:actor}) as
   {samples?:Sample[]};
  for(const sample of preview.samples??[]){
   const sha=sample.payload?.snapshot_sha256??sample.payload?.row?.snapshot_sha256;
   const source=sample.dataset===DATASETS.facts('CN')?'tushare':sample.dataset===DATASETS.facts('US')?'edgar':null;
   const issuer=sample.natural_key?.split(':')[0];
   if(sample.vendor_path){
    const {data}=await admin.storage.from('vendor-raw').createSignedUrl(sample.vendor_path,300);
    sample.original_url=data?.signedUrl??null;
   }else if(!sample.original_url&&source&&sha&&/^[a-f0-9]{64}$/.test(sha)&&/^[a-f0-9-]{36}$/.test(issuer)){
    const {data}=await admin.storage.from(SNAPSHOT_BUCKET).createSignedUrl(snapshotPath(source,issuer,sha),300);
    sample.original_url=data?.signedUrl??null;
   }
   delete sample.vendor_path;
  }
  return preview;
 });
}
