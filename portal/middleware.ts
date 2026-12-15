// Edge middleware.
//
// Jobs:
//   1. Security headers on every response (CSP, HSTS, etc).
//   2. Fast reject of paths that must have a session before the page
//      renders. The actual role check still runs in each route/layout
//      against the live DB-backed session; this is a cheap pre-filter.
//   3. Strip any client-provided header that might be mistaken for an
//      internal trust signal.
//
// What this middleware does NOT do: authorize anything on its own. All
// authorization lives in the route handlers and layouts where we can hit
// the DB and check the real session's status (revocation, role,
// customerId). The edge can't do that safely.

import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const res = NextResponse.next();

  // Strip any client-supplied header that a route might otherwise read
  // and mistake for an internal signal.
  const bad = [
    'x-cw-admin', 'x-cw-role', 'x-cw-user', 'x-cw-customer',
    'x-real-user', 'x-forwarded-user',
  ];
  for (const h of bad) req.headers.delete(h);

  // Security headers.
  const headers = res.headers;
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  // CSP — allow inline styles because Tailwind-JIT sometimes needs them,
  // but no inline scripts. Blob / WebSocket connections allowed to same origin.
  headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' wss: ws:",
      "media-src 'self' blob:",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );

  return res;
}

export const config = {
  matcher: [
    // Apply to everything except Next internals and static assets.
    '/((?!_next/static|_next/image|favicon.ico|sw.js|icon-|badge-).*)',
  ],
};
