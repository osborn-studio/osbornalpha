import {NextResponse} from 'next/server';
import {AdminForbidden,AdminUnauthenticated,requireAdminUser} from '@/lib/admin/auth';
import {supabaseTableClient} from '@/lib/db/table-client';
import {readRulers} from '@/lib/dq/rulers';
import {latestSnapshotAt,readTrend} from '@/lib/dq/rulers/snapshot';
import {RULERS,unmeasured} from '@/lib/dq/rulers/types';
import {getAdminSupabase} from '@/lib/supabase/admin';

export const dynamic='force-dynamic';

export async function GET(){
 try{
  await requireAdminUser();
  const client=supabaseTableClient(getAdminSupabase()),now=new Date();
  const [readings,trends,snapshotAt]=await Promise.all([
   readRulers(client,now),
   Promise.all(RULERS.map(id=>readTrend(id,8,client,now).catch(()=>null))),
   latestSnapshotAt(client).catch(()=>null),
  ]);
  const trend=Object.fromEntries(RULERS.map((id,i)=>{
   if(!trends[i])readings[i]=unmeasured(id,{read_error:true});
   return [id,trends[i]??[]];
  }));
  return NextResponse.json({readings,trend,snapshotAt});
 }catch(error){
  if(error instanceof AdminUnauthenticated)return NextResponse.json({error:'authentication required'},{status:401});
  if(error instanceof AdminForbidden)return NextResponse.json({error:'admin role required'},{status:403});
  return NextResponse.json({error:'dq rulers unavailable'},{status:500});
 }
}
