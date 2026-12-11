// Middleware gate: public /api/companies/* never touches the Supabase session (shared-cache safety, plan Task 9 review).
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import { FROZEN_API_PREFIXES, FROZEN_PAGE_EXACT, FROZEN_PAGE_PREFIXES } from './lib/frozen/routes';

const mocks=vi.hoisted(()=>({getUser:vi.fn(),create:vi.fn()}));
vi.mock('@supabase/ssr',()=>({createServerClient:(...a:unknown[])=>{mocks.create(...a);return {auth:{getUser:mocks.getUser}};}}));

import {middleware} from './middleware';

const req=(path:string)=>new NextRequest(`https://alpha.example${path}`,{headers:{cookie:'sb-x-auth-token=abc'}});
describe('middleware auth gate',()=>{
 beforeEach(()=>{vi.clearAllMocks();vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://proj.supabase.co');vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY','anon');mocks.getUser.mockResolvedValue({data:{user:null}});});
 afterEach(()=>vi.unstubAllEnvs());
 it.each(['/manifest.json','/manifest.json?v=1'])('%s is public without a session lookup',async path=>{
  const res=await middleware(new NextRequest(`https://alpha.example${path}`));
  expect(res.status).toBe(200);
  expect(res.headers.get('x-middleware-next')).toBe('1');
  expect(res.headers.get('location')).toBeNull();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(res.headers.get('set-cookie')).toBeNull();
 });
 it.each(['/pricing', '/en/pricing'])('%s remains public for signed-out readers', async path => {
  const res = await middleware(new NextRequest(`https://alpha.example${path}`));
  expect(res.status).toBe(200);
  expect(res.headers.get('location')).toBeNull();
  if (path === '/en/pricing') {
   expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe('/pricing');
   expect(res.headers.get('x-middleware-request-x-app-locale')).toBe('en');
  } else {
   expect(res.headers.get('x-middleware-next')).toBe('1');
  }
 });
 it.each(['/macro','/manifest.json/private','/manifest.json.bak','/private.json'])('%s still requires authentication',async path=>{
  const res=await middleware(new NextRequest(`https://alpha.example${path}`));
  expect(mocks.getUser).toHaveBeenCalledTimes(1);
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toBe(`https://alpha.example/login?next=${encodeURIComponent(path)}`);
 });
 it('keeps industry selectors in the login destination without forwarding credentials or nested returns',async()=>{
  const res=await middleware(req('/intel/industries?scheme=sic&metric=member_count&access_token=private&next=https://evil.example'));
  expect(res.status).toBe(307);
  expect(new URL(res.headers.get('location')!).searchParams.get('next')).toBe('/intel/industries?scheme=sic&metric=member_count');
 });
 it.each([
  { user: { id: 'user-1' }, destination: '/macro' },
  { user: null, destination: '/login?next=%2Fmacro' },
 ])('redirects /en/macro to $destination and remembers English', async ({ user, destination }) => {
  mocks.getUser.mockResolvedValue({ data: { user } });
  const res = await middleware(new NextRequest('https://alpha.example/en/macro', {
   headers: { cookie: 'NEXT_LOCALE=zh' },
  }));
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toBe(`https://alpha.example${destination}`);
  const cookie = res.headers.get('set-cookie')?.split(/;\s*/);
  expect(cookie?.[0]).toBe('NEXT_LOCALE=en');
  expect(cookie?.slice(1).sort()).toEqual(['Max-Age=31536000', 'Path=/']);
 });
 it.each([{ id: 'user-1' }, null])('leaves the language cookie alone on /macro (%j)', async user => {
  mocks.getUser.mockResolvedValue({ data: { user } });
  const res = await middleware(new NextRequest('https://alpha.example/macro', {
   headers: { cookie: 'NEXT_LOCALE=zh' },
  }));
  expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
 });
 it('preserves selectors through the locale canonicalization and auth redirects',async()=>{
  const path = '/en/intel/industries?scheme=sic&metric=member_count';
  const signedOut = await middleware(req(path));
  const login = new URL(signedOut.headers.get('location')!);
  expect(login.pathname).toBe('/login');
  expect(login.searchParams.get('next')).toBe('/intel/industries?scheme=sic&metric=member_count');
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  const signedIn = await middleware(req(path));
  expect(signedIn.headers.get('location')).toBe('https://alpha.example/intel/industries?scheme=sic&metric=member_count');
 });
 it('allows an authenticated industry request without redirecting',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:{id:'user-1'}}});
  const res=await middleware(req('/intel/industries?scheme=sic&metric=member_count'));
  expect(res.headers.get('location')).toBeNull();
  expect(res.headers.get('x-middleware-next')).toBe('1');
 });
 it.each(['/api/companies','/api/companies/AAPL/statements','/en/api/companies/AAPL/facts'])('%s: no client, no getUser, no Set-Cookie',async path=>{
  const res=await middleware(req(path));
  expect(mocks.create).not.toHaveBeenCalled();expect(mocks.getUser).not.toHaveBeenCalled();
  expect(res.headers.get('set-cookie')).toBeNull();
 });
 it.each(['/api/admin/companies/AAPL/statements','/api/tracking/inbox','/api/companiesx'])('%s still runs the session refresh',async path=>{
  await middleware(req(path));
  expect(mocks.getUser).toHaveBeenCalledTimes(1);
 });
 it('skips the cookie lookup only for the enabled simulation import POST', async () => {
  const path = '/api/integrations/feishu/simulation';
  const post = (suffix = '') => new NextRequest(`https://alpha.example${path}${suffix}`, {method:'POST'});
  vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'true');
  const response = await middleware(post());
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(mocks.getUser).not.toHaveBeenCalled();
  await middleware(req(path));
  await middleware(post('/other'));
  vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'false');
  await middleware(post());
  expect(mocks.getUser).toHaveBeenCalledTimes(3);
 });
 it('uses the exact authenticated overview GET without running a browser session check', async () => {
  const path = '/api/integrations/feishu/overview';
  vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'true');
  expect((await middleware(req(path))).headers.get('x-middleware-next')).toBe('1');
  expect(mocks.getUser).not.toHaveBeenCalled();
  await middleware(new NextRequest('https://alpha.example'+path, {method:'POST'}));
  await middleware(req(path+'/other'));
  vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'false');
  await middleware(req(path));
  expect(mocks.getUser).toHaveBeenCalledTimes(3);
 });
 it('sends an authenticated login visitor to macro',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:{id:'user-1'}}});
  const res=await middleware(req('/login'));
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toMatch(/\/macro$/);
 });

 describe.each([
  { session: 'signed out', user: null },
  { session: 'signed in', user: { id: 'user-1' } },
 ])('frozen pages ($session)', ({ user }) => {
  it.each([...FROZEN_PAGE_PREFIXES, ...FROZEN_PAGE_EXACT])('%s rewrites to the site 404', async (path) => {
   mocks.getUser.mockResolvedValue({ data: { user } });
   const res = await middleware(req(path));
   expect(res.status).toBe(404);
   expect(res.headers.get('location')).toBeNull();
   expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe('/_not-found');
   expect(mocks.create).not.toHaveBeenCalled();
  });
 });

 it.each(FROZEN_API_PREFIXES)('%s returns a JSON 404 without session lookup', async (path) => {
  const res = await middleware(req(path));
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: 'not_found' });
  expect(mocks.create).not.toHaveBeenCalled();
 });

 it('/en/radar rewrites to the site 404 with the English locale', async () => {
  const res = await middleware(req('/en/radar'));
  expect(res.status).toBe(404);
  expect(res.headers.get('location')).toBeNull();
  expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe('/_not-found');
  expect(res.headers.get('x-middleware-request-x-app-locale')).toBe('en');
 });

 it.each(['/radar', '/en/api/brief/preview'])('%s stays frozen without Supabase configuration', async (path) => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', undefined);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', undefined);
  const res = await middleware(req(path));
  expect(res.status).toBe(404);
  expect(mocks.create).not.toHaveBeenCalled();
 });

 it('/tools/dcf still requires a session', async () => {
  const signedOut = await middleware(req('/tools/dcf'));
  expect(signedOut.status).toBe(307);
  expect(signedOut.headers.get('location')).toBe('https://alpha.example/login?next=%2Ftools%2Fdcf');
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  const signedIn = await middleware(req('/tools/dcf'));
  expect(signedIn.status).toBe(200);
  expect(signedIn.headers.get('x-middleware-next')).toBe('1');
 });

 it('/api/evaluator/v1/x still passes through', async () => {
  const res = await middleware(req('/api/evaluator/v1/x'));
  expect(res.status).toBe(200);
  expect(res.headers.get('x-middleware-next')).toBe('1');
 });
});
