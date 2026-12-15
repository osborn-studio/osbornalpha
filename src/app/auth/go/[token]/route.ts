import { NextResponse } from 'next/server';
import { loginReturnDestination } from '@/lib/auth/return-destination';
import { matchesSharedLoginToken, sharedLoginConfig, sharedLoginTargetAllowed, signInAsOwner } from '@/lib/auth/shared-login';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { getServerSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface Ctx { params: Promise<{ token: string }> }

// The secret sits in the path, so keep it out of caches and Referer headers.
const headers = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

function notFound() {
  return new NextResponse('Not found', { status: 404, headers });
}

function confirmation(request: Request, email?: string) {
  const en = /(?:^|; *)NEXT_LOCALE=en(?:;|$)/.test(request.headers.get('cookie') ?? '');
  const initial = email?.match(/^[a-z0-9]/i)?.[0] ?? '';
  return new NextResponse(`<!doctype html><html lang="${en ? 'en' : 'zh'}">
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${en ? 'Switch accounts' : '切换账户'}</title>
    <style>body{font:16px/1.65 system-ui;background:#f6f7fa;color:#182333;padding:8vh 12px}
    main{max-width:30rem;margin:auto;background:white;padding:24px;border:1px solid #ddd;border-radius:14px}
    h1{font-size:22px}a,button{display:inline-block;font:inherit;padding:10px 14px;border:1px solid #ddd;border-radius:8px;background:white;cursor:pointer}
    a{color:white;background:#174ead;text-decoration:none;margin:6px 0}</style>
    <main>Osborn Alpha<h1>${en ? 'Switch to the simulation account?' : '要切换到模拟账户吗？'}</h1>
    <p>${initial}*** · ${en ? 'Continuing signs you out of your own account in this browser. Anyone with the link can see entries in the shared account.' : '继续后，你自己的账户会在这个浏览器上退出。群里拿到链接的人都能看到模拟账户里的记录。'}</p>
    <form method="post"><a autofocus href="/macro">${en ? 'Stay in my account' : '留在我的账户'}</a>
    <button name="choice" value="switch">${en ? 'Switch to simulation' : '切换到模拟账户'}</button></form></main></html>`,
    {headers: {...headers, 'content-type':'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}

export async function POST(request: Request, ctx: Ctx) {
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      (await request.formData().catch(() => null))?.get('choice') !== 'switch') return notFound();
  return GET(request, ctx);
}

export async function GET(request: Request, { params }: Ctx) {
  const config = sharedLoginConfig();
  const { token } = await params;
  if (!config || !matchesSharedLoginToken(token, config.token)) return notFound();

  const url = new URL(request.url);
  const requested = url.searchParams.get('next');
  const next = requested ? loginReturnDestination(requested) : '/analyst';
  const supabase = await getServerSupabase();
  try {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error && error.name !== 'AuthSessionMissingError') return notFound();
    if (user?.id?.toLowerCase() !== config.ownerId) {
      const admin = getAdminSupabase();
      if (!await sharedLoginTargetAllowed(admin, config.ownerId)) return notFound();
      if (user && request.method !== 'POST') return confirmation(request, user.email);
      await signInAsOwner(admin, supabase, config.ownerId);
      await (supabase.from('user_events') as any).insert({
        user_id: config.ownerId,
        event_name: 'shared_login',
        path: '/auth/go',
        metadata: { next },
      });
    }
  } catch {
    return NextResponse.redirect(`${url.origin}/login?error=auth_failed`, { headers, status: 303 });
  }
  return NextResponse.redirect(`${url.origin}${next}`, { headers, status: request.method === 'POST' ? 303 : 307 });
}
