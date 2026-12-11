import { LANDING_CACHE_SECONDS, landingDeps, readLanding } from '@/lib/public-landing/read';

export async function GET() {
  return Response.json(await readLanding(landingDeps), {
    headers: { 'Cache-Control': `public, s-maxage=${LANDING_CACHE_SECONDS}` },
  });
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: 'GET' } });
}

export {
  methodNotAllowed as HEAD, methodNotAllowed as OPTIONS, methodNotAllowed as POST,
  methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE,
};
