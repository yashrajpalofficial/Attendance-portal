// First-run admin bootstrap. Creates the initial ADMIN user from env
// vars the first time this endpoint is hit. Does NOTHING if any user
// already exists — a hard safety rail so this can never be used to
// overwrite credentials on a live portal.
//
// Required env:
//   BOOTSTRAP_SECRET    one-time-ish secret you set in Vercel — must match
//                       the `?secret=` query param. Prevents random bots
//                       hitting this on a brand new deploy before you do.
//   BOOTSTRAP_EMAIL     admin's login email
//   BOOTSTRAP_PASSWORD  admin's password (min 10 chars)
//   BOOTSTRAP_NAME      display name (optional, defaults to "Admin")
//
// Visit  https://<your-portal>/api/bootstrap?secret=<BOOTSTRAP_SECRET>
// ONCE from your phone. If users already exist, it refuses.
// Remove BOOTSTRAP_* env vars from Vercel afterwards for safety.

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { constantTimeEquals } from '@/lib/ids';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const providedSecret = url.searchParams.get('secret') ?? '';
  const expectedSecret = process.env.BOOTSTRAP_SECRET ?? '';
  const email = process.env.BOOTSTRAP_EMAIL ?? '';
  const password = process.env.BOOTSTRAP_PASSWORD ?? '';
  const name = process.env.BOOTSTRAP_NAME ?? 'Admin';

  if (!expectedSecret || !email || !password) {
    return NextResponse.json({
      ok: false,
      error: 'Bootstrap not configured. Set BOOTSTRAP_SECRET, BOOTSTRAP_EMAIL, BOOTSTRAP_PASSWORD in Vercel env.',
    }, { status: 503 });
  }

  // Must be at least 10 characters; constant-time compare to resist timing probes.
  if (providedSecret.length !== expectedSecret.length ||
      !constantTimeEquals(providedSecret, expectedSecret)) {
    // Generic 404 so a scanner can't tell the endpoint exists.
    return new Response('Not found', { status: 404 });
  }

  if (password.length < 10) {
    return NextResponse.json({
      ok: false,
      error: 'BOOTSTRAP_PASSWORD must be at least 10 characters.',
    }, { status: 400 });
  }

  const existingCount = await db.user.count();
  if (existingCount > 0) {
    return NextResponse.json({
      ok: false,
      error: 'Users already exist. Bootstrap is only allowed on an empty database. Sign in normally, or clear the database first.',
    }, { status: 409 });
  }

  const lowered = email.toLowerCase();
  const hash = await hashPassword(password);
  const admin = await db.user.create({
    data: {
      email: lowered,
      displayName: name,
      role: 'ADMIN',
      passwordHash: hash,
    },
  });

  return NextResponse.json({
    ok: true,
    message: 'Admin created. Now go sign in at /login, then REMOVE the BOOTSTRAP_* env vars from Vercel.',
    adminEmail: admin.email,
  });
}
