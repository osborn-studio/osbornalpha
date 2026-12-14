import {mayServe,viewerLevel} from '@/lib/sources/audience';
// src/app/api/macro/evidence/[sha256]/route.ts
// GET /api/macro/evidence/[sha256] (spec §3.2 drawer, §8): evidence object metadata, every retrieval
// receipt of those bytes, and a 60-second signed download URL from the private macro-raw bucket.
import {NextResponse} from 'next/server';
import {CATALOG_VERSION} from '@/lib/macro/catalog';
import {SHA256_RE,SIGNED_URL_SECONDS,errorResponse,failureResponse,macroRouteDeps,requireSessionUser} from '@/lib/macro/route-helpers';

export const dynamic='force-dynamic';
export async function GET(_req:Request,{params}:{params:Promise<{sha256:string}>}){
 const auth=await requireSessionUser();if(!auth.ok)return auth.response;
 const {sha256}=await params;
 if(!SHA256_RE.test(sha256))return errorResponse('invalid_parameter:sha256','invalid sha256',400);
 try{
  const deps=macroRouteDeps(auth.session);
  const obj=await deps.db.evidenceObject(sha256);
  if(!obj&&deps.evidenceMetadata){
   const meta=await deps.evidenceMetadata(sha256);
   if(!meta)return errorResponse('not_found','evidence not found',404);
   if(!mayServe(meta.source,'macro_series','signed_in'))return NextResponse.json({...meta,restricted:true},{headers:{'Cache-Control':'no-store'}});
  }
  if(!obj)return errorResponse('not_found','evidence not found',404);
  if(!mayServe(obj.adapter,'macro_series','signed_in')&&await viewerLevel({session:auth.session,userId:auth.user.id})!=='admin'){
   const receipts=await deps.db.retrievalsOf(sha256);
   return NextResponse.json({restricted:true,source:obj.adapter,fetched_at:receipts[0]?.fetched_at??null},{headers:{'Cache-Control':'no-store'}});
  }
  const [retrievals,url]=await Promise.all([deps.db.retrievalsOf(sha256),deps.signedUrl(obj.object_path,SIGNED_URL_SECONDS)]);
  return NextResponse.json({catalogVersion:CATALOG_VERSION,evidence:obj,retrievals,download:{url,expiresIn:SIGNED_URL_SECONDS}},{status:200,headers:{'Cache-Control':'no-store'}});
 }catch(e){return failureResponse(e,'macro-evidence');}
}
