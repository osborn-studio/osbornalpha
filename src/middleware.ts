import {mfaError} from '@/lib/admin/mfa';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { loginReturnDestination } from '@/lib/auth/return-destination';
import { isFrozenPath } from '@/lib/frozen/routes';
import { isScannerPath } from '@/lib/security/scanner-paths';

/**
 * Auth gate. The product is NOT publicly browsable — only the marketing
 * and auth pages are public; everything else requires a Supabase
 * session. Unauthenticated requests to protected paths are redirected to /login;
 * authenticated users hitting /login or /register are sent to /macro.
 * When Supabase env vars are absent (local dev), the gate is disabled so the app
 * still runs. The (app)/layout.tsx server guard is the belt-and-suspenders backup.
 */
const PUBLIC_PATHS = new Set([
  '/', '/about', '/pricing', '/track-record', '/login', '/register', '/forgot-password', '/reset-password',
]);

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/auth/')) return true; // OAuth / email callbacks
  if (pathname.startsWith('/api/')) return true;  // API routes carry their own RLS/auth
  return false;
}

// /en or /en/<path> — the public-page locale prefix (middleware-rewrite
// strategy, no [locale] route segment; see docs/superpowers/specs/2026-07-03-g1-i18n-design.md).
const EN_PREFIX = /^\/en(\/|$)/;

function stripEnPrefix(pathname: string): string {
  const stripped = pathname.replace(/^\/en/, '');
  return stripped === '' ? '/' : stripped;
}

/**
 * Build a request-headers-cloning NextResponse.rewrite so the x-app-locale
 * header actually reaches the RSC layer (src/i18n/request.ts reads it via
 * next/headers). Passing `{ request: { headers } }` is the Next 14-supported
 * way to inject a header that downstream server components can see — setting
 * it only on the *response* headers (res.headers.set) does not propagate to
 * the request the RSC render sees.
 */
function rewriteWithLocale(request: NextRequest, pathname: string, locale?: string, status = 200) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  if (!locale) return NextResponse.rewrite(url, { status });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-app-locale', locale);
  return NextResponse.rewrite(url, { status, request: { headers: requestHeaders } });
}

export async function middleware(request: NextRequest) {
  const { pathname: rawPathname } = request.nextUrl;

  if (isScannerPath(rawPathname)) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: { 'cache-control': 'public, max-age=3600' },
    });
  }

  // Public static web manifest: browsers fetch it without a session.
  if (rawPathname === '/manifest.json') return NextResponse.next({ request });

  const isEnPrefixed = EN_PREFIX.test(rawPathname);
  const pathname = isEnPrefixed ? stripEnPrefix(rawPathname) : rawPathname;

  const frozen = isFrozenPath(pathname);
  if (frozen === 'api') {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }
  if (frozen === 'page') {
    // Next's App Router renders src/app/not-found.tsx for this destination.
    return rewriteWithLocale(request, '/_not-found', isEnPrefixed ? 'en' : undefined, 404);
  }

  // Protected pages keep their unprefixed URLs and carry English in a cookie.
  const protectedEn = isEnPrefixed && !isPublic(pathname);
  const destination = protectedEn ? loginReturnDestination(pathname + request.nextUrl.search) : null;

  const response = destination
    ? NextResponse.redirect(new URL(destination, request.url))
    : isEnPrefixed
      ? rewriteWithLocale(request, pathname, 'en')
      : pathname === '/track-record'
        ? rewriteWithLocale(request, pathname, 'zh')
        : NextResponse.next({ request });
  function withEnglishPreference() {
    // Match language-preference.ts. Append after any session cookies are set.
    response.headers.append('Set-Cookie', 'NEXT_LOCALE=en; Path=/; Max-Age=31536000');
    return response;
  }

  // COMPANY: public composed company routes are session-independent (shared-cache safe): the
  // gate must not run getUser() (it may Set-Cookie). /api/admin/companies and /api/tracking are NOT exempt.
  if (pathname === '/api/companies' || pathname.startsWith('/api/companies/')) return response;
  // END COMPANY

  // These two machine endpoints validate the bound connector token inside their handlers.
  if (process.env.FEISHU_SIMULATION_INGEST_ENABLED === 'true' && (
    (request.method === 'POST' && rawPathname === '/api/integrations/feishu/simulation') ||
    (request.method === 'GET' && rawPathname === '/api/integrations/feishu/overview')
  )) return response;

  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!sbUrl || !sbKey || sbUrl.includes('placeholder')) return destination ? withEnglishPreference() : response;

  const supabase = createServerClient(sbUrl, sbKey, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(toSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        toSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options as any);
        });
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();

  // Handlers independently enforce assurance. Give every management route
  // the same challenge response before individual error adapters run.
  if (user && /^\/(?:api\/)?(?:admin|research)(?:\/|$)|^\/api\/brief\/send$/.test(pathname)) {
    const {data, error} = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (!error && data?.role === 'admin') {
      const reason = await mfaError(supabase.auth, user);
      if (reason) {
        const url = new URL('/settings', request.url);
        url.searchParams.set('next', loginReturnDestination(pathname));
        url.hash = 'security';
        const challenge = pathname.startsWith('/api/')
          ? NextResponse.json({error: reason}, {status: 403})
          : NextResponse.redirect(url);
        response.cookies.getAll().forEach(cookie => challenge.cookies.set(cookie));
        return challenge;
      }
    }
  }

  if (destination) {
    if (!user) {
      const url = new URL('/login', request.url);
      url.searchParams.set('next', destination);
      response.headers.set('location', url.toString());
    }
    return withEnglishPreference();
  }

  // Note: `pathname` here is already the stripped (unprefixed) path, so the
  // `next` query param never carries an /en prefix into /login.
  if (user && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/macro', request.url));
  }
  if (!user && !isPublic(pathname)) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', loginReturnDestination(pathname + request.nextUrl.search));
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
