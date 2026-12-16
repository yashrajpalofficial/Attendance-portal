// Edge middleware.
//
// Jobs:
//   1. Security headers on every response (CSP, HSTS, etc).
//   2. Origin-based CSRF defense: refuse mutating requests whose Origin
//      header doesn't match the Host. Browsers always send a correct
//      Origin on a fetch, so this is a cheap, no-token CSRF block.
//   3. Strip any client-supplied header that a route might mistake for
//      an internal trust signal.
//
// What this middleware does NOT do: authorize anything. Role and tenant
// checks run in route handlers and layouts against the live DB-backed
// session.

import { NextResponse, type NextRequest } from 'next/server';

// Methods that can change server state. GET/HEAD/OPTIONS are exempt.
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Routes that MUST allow a cross-origin call. Keep this list tiny.
// (Nothing qualifies right now — agent uses WebSocket, which bypasses
// middleware. Web Push subscribe is same-origin from the SW.)
const CROSS_ORIGIN_ALLOW: string[] = [];

export function middleware(req: NextRequest) {
  // 1. Strip client-supplied trust-looking headers BEFORE routing.
  //    Even if we never read them, a future refactor must not be able to.
  const bad = [
    'x-cw-admin', 'x-cw-role', 'x-cw-user', 'x-cw-customer',
    'x-real-user', 'x-forwarded-user', 'x-remote-user',
    'x-admin', 'x-role',
  ];
  for (const h of bad) req.headers.delete(h);

  // 2. Origin check on mutating requests.
  // Accept any of: direct Host, X-Forwarded-Host (what Render/Fly/CF
  // put the public host into after proxying), or the URL Next.js
  // reconstructed. A browser's Origin matching any of these means the
  // request was made from our own origin and is safe.
  if (MUTATING.has(req.method)) {
    const originHdr = req.headers.get('origin');
    const refererHdr = req.headers.get('referer');
    const directHost = req.headers.get('host');
    const fwdHost = req.headers.get('x-forwarded-host');
    const nextHost = req.nextUrl.host;
    const allowedHosts = new Set<string>();
    if (directHost) allowedHosts.add(directHost.toLowerCase());
    if (fwdHost) {
      for (const h of fwdHost.split(',')) {
        const t = h.trim().toLowerCase();
        if (t) allowedHosts.add(t);
      }
    }
    if (nextHost) allowedHosts.add(nextHost.toLowerCase());

    const allowedPath = CROSS_ORIGIN_ALLOW.some((p) => req.nextUrl.pathname.startsWith(p));
    if (!allowedPath && allowedHosts.size > 0) {
      const sameOrigin = (val: string | null) => {
        if (!val) return false;
        try {
          const u = new URL(val);
          return allowedHosts.has(u.host.toLowerCase());
        } catch { return false; }
      };
      const okOrigin = originHdr ? sameOrigin(originHdr) : null;
      const okReferer = refererHdr ? sameOrigin(refererHdr) : null;
      const pass = okOrigin === true || (okOrigin === null && okReferer === true);
      if (!pass) {
        const detail = `origin=${originHdr || ''} referer=${refererHdr || ''} allowed=${[...allowedHosts].join(',')}`;
        return new NextResponse(
          JSON.stringify({ error: 'cross-origin request refused', detail }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }
    }
  }

  const res = NextResponse.next();
  const h = res.headers;

  h.set('X-Frame-Options', 'DENY');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  h.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');

  // CSP — same-origin everything. 'unsafe-inline' in style-src is needed
  // for Tailwind's JIT mode which still emits a few inline rules. No
  // inline scripts. WebSocket connections scoped to same origin only.
  h.set('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join('; '));

  return res;
}

export const config = {
  matcher: [
    // Apply to everything except Next internals and static assets.
    '/((?!_next/static|_next/image|favicon.ico|sw.js|icon-|badge-).*)',
  ],
};
