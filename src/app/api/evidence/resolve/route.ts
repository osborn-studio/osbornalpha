import {viewerLevel} from '@/lib/sources/audience';
import {productionResolver} from '@/lib/evidence';
import {gradeOf} from '@/lib/evidence/grade';
import {parseRef,type EvidenceRef} from '@/lib/evidence/ref';
import {requireSessionUser} from '@/lib/macro/route-helpers';

const headers={'Cache-Control':'private, no-store'};

export async function GET(req:Request){
 const auth=await requireSessionUser();
 if(!auth.ok)return Response.json({error:'unauthorized'},{status:401,headers});

 const params=new URL(req.url).searchParams;
 const encoded=params.get('ref')??'';
 let ref:EvidenceRef;
 try{
  const bytes=Buffer.from(encoded,'base64url');
  // Buffer silently accepts non-alphabet characters and truncated input.
  if(bytes.toString('base64url')!==encoded)throw new Error('invalid_ref');
  ref=parseRef(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
 }catch{
  return Response.json({error:'invalid_ref'},{status:400,headers});
 }

 const locale=params.get('locale')==='en'?'en':'zh';
 const {resolved}=await productionResolver(await viewerLevel({session:auth.session,userId:auth.user.id})).resolve([ref],{audience:'public',now:new Date(),locale});
 const {state,reason,drawer,display}=resolved[0];
 const grade=state==='ok'&&drawer&&'source' in drawer?gradeOf(drawer):null;
 return Response.json({state,reason,grade,drawer,display},{headers});
}
