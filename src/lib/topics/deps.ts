import {viewerLevel} from '@/lib/sources/audience';
import {evidenceAllowed} from '@/lib/evidence/audience';
import type {EvidenceRef} from '@/lib/evidence/ref';
// Topic public dependency wiring and service preview projection (spec §6).
import {publicLicenceRow} from './licences';
import type {SupabaseClient} from '@supabase/supabase-js';
import {getServerSupabase} from '@/lib/supabase/server';
import {supabaseTableClient} from '@/lib/db/table-client';
import {productionResolver} from '@/lib/evidence';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {fixtureMode} from './e2e-fixture';
import {supabaseTopicsDb} from './db';
import type {TopicsDb} from './types';
import type {PublicTopicRow} from './database-types';
export interface PublicDeps{allowed?:(ref:EvidenceRef)=>Promise<boolean>;db:Pick<TopicsDb,'publicOpen'|'publicTopics'|'publicTopicBySlug'|'publicVersions'|'publicDrift'|'publicLicenceStatus'>;now():Date;preview:boolean}
export function serviceDeps(){
 const admin=getAdminSupabase();
 return {tables:supabaseTableClient(admin),db:supabaseTopicsDb({admin}),resolver:productionResolver(),now:()=>new Date()};
}
export async function cronDeps(){
 if(fixtureMode())return (await import('./admin-fixture')).adminFixtureDeps();
 return serviceDeps();
}
let fixture:PublicDeps|undefined;
export async function publicDeps():Promise<PublicDeps>{
 if(fixtureMode()){
  const {fixtureDeps}=await import('./fixtures/deps');
  return fixture=fixtureDeps();
 }
 const viewer=await viewerLevel();
 let tables:ReturnType<typeof supabaseTableClient>|undefined;
 return {allowed:ref=>evidenceAllowed(tables??=supabaseTableClient(getAdminSupabase()),ref,viewer),db:supabaseTopicsDb({session:await getServerSupabase() as unknown as SupabaseClient}),now:()=>new Date(),preview:false};
}
export function previewDeps():PublicDeps{
 if(fixtureMode())return fixture??={preview:false,now:()=>new Date('2026-11-15T00:00:00Z'),db:{
  publicLicenceStatus:async ids=>(await publicDeps()).db.publicLicenceStatus(ids),
  publicOpen:async()=> (await publicDeps()).db.publicOpen(),
  publicTopics:async()=> (await publicDeps()).db.publicTopics(),
  publicTopicBySlug:async slug=> (await publicDeps()).db.publicTopicBySlug(slug),
  publicVersions:async id=> (await publicDeps()).db.publicVersions(id),
  publicDrift:async id=> (await publicDeps()).db.publicDrift(id),
 }};
 const db=supabaseTopicsDb({admin:getAdminSupabase()});
 const publicTopics=async():Promise<PublicTopicRow[]>=>{
  const [topics,settings]=await Promise.all([db.adminTopics(),db.settings()]);
  return Promise.all(topics.filter(t=>t.status!=='draft').map(async t=>{
   const versions=await db.versionsOfTopic(t.topic_id);
   const v=versions.find(v=>v.version_id===t.current_version_id&&v.unpublished_at===null);
   return {topic_id:t.topic_id,topic_slug:t.topic_slug,category:t.category,status:t.status,retired_reason:t.retired_reason,
    current_version_id:v?.version_id??null,version_no:v?.version_no??null,published_at:v?.published_at??null,cutoff:v?.cutoff??null,
    title_zh:v?.snapshot.topic.title.zh??null,title_en:v?.snapshot.topic.title.en??null,dek_zh:v?.snapshot.topic.dek.zh??null,dek_en:v?.snapshot.topic.dek.en??null,
    evidence_counts:v?.snapshot.counts??null,drift_checked_at:settings.drift_checked_at};
  }));
 };
 const tables=supabaseTableClient(getAdminSupabase());
 return {allowed:ref=>evidenceAllowed(tables,ref,'admin'),preview:true,now:()=>new Date(),db:{
  publicLicenceStatus:async ids=>(await db.licences()).filter(l=>ids.includes(l.licence_id)).map(publicLicenceRow),
  publicOpen:async()=>true,publicTopics,
  publicTopicBySlug:async slug=>(await publicTopics()).find(t=>t.topic_slug===slug)??null,
  async publicVersions(id){
   const topic=(await db.adminTopics()).find(t=>t.topic_id===id&&t.status!=='draft');if(!topic)return [];
   return (await db.versionsOfTopic(id)).map(v=>({version_id:v.version_id,topic_id:id,topic_slug:topic.topic_slug,version_no:v.version_no,
    cutoff:v.cutoff,published_at:v.published_at,supersedes_version_id:v.supersedes_version_id,unpublished_at:v.unpublished_at,
    unpublish_reason:v.unpublish_reason,snapshot_hash:v.snapshot_hash,snapshot:v.unpublished_at===null?v.snapshot:null}));
  },
  async publicDrift(id){
   for(const topic of (await db.adminTopics()).filter(t=>t.status!=='draft')){
    if((await db.versionsOfTopic(topic.topic_id)).some(v=>v.version_id===id&&v.unpublished_at===null)){
     return db.driftOf(id);
    }
   }
   return [];
  },
 }};
}
