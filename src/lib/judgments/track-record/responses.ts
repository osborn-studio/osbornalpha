import {NextResponse} from 'next/server';
import {errorResponse,paramErrorResponse} from '../route-utils';

export async function publicRecord(enabled:boolean,read:()=>Promise<unknown>){
 if(!enabled)return errorResponse('not_found','未找到 / Not found',404);
 try{
  const body=await read();
  if(body===null)return errorResponse('not_found','未找到 / Not found',404);
  return NextResponse.json(body,{headers:{'Cache-Control':'public, s-maxage=300'}});
 }catch(e){
  return paramErrorResponse(e)??NextResponse.json({error:{code:'track_record_unavailable'}},{status:503,headers:{'Cache-Control':'no-store'}});
 }
}
