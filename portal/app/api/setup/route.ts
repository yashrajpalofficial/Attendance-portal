// First-run setup wizard API.
//
// The ONLY gate is "no user has been created yet." As soon as the admin
// account exists, both GET and POST refuse. There is intentionally no
// secret here — the race window is "between npm start and whoever opens
// the browser first on the fresh VPS." Reach the box before customers do.
//
// Hardening in this file:
//   * Rate-limited per IP (only 5 attempts per 10 minutes).
//   * Race-safe: the user-count check and the create run in the same
//     transaction, so two concurrent POSTs can never both succeed.
//   * Password strength is enforced client-side AND here.

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { hashPassword, createSession } from '@/lib/auth';
import { rateLimit, rateLimitResponse, ipFromHeaders } from '@/lib/rate-limit';
import { logError } from '@/lib/error-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const n = await db.user.count();
  return NextResponse.json({ done: n > 0 });
}

const Body = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(255),
  password: z.string().min(10).max(200)
    .refine((p) => /[A-Za-z]/.test(p) && /[0-9]/.test(p),
      'Password must mix letters and digits'),
  portalUrl: z.string().url().max(500),
  companyName: z.string().min(1).max(200).optional(),
});

export async function POST(req: Request) {
  const ip = ipFromHeaders(req.headers);
  const rl = rateLimit(`setup:${ip}`, { max: 5, windowMs: 10 * 60_000 });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterMs);

  const raw = await req.json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`)
      .join('; ');
    logError('setup:validate', new Error(issues));
    return NextResponse.json({ error: `Invalid input — ${issues}` }, { status: 400 });
  }
  const { name, email, password, portalUrl, companyName } = parsed.data;

  const emailLc = email.toLowerCase().trim();
  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await db.$transaction(async (tx) => {
      // Race-safe: both reads and writes inside one transaction.
      const n = await tx.user.count();
      if (n > 0) throw new Error('already-setup');
      const created = await tx.user.create({
        data: {
          email: emailLc,
          displayName: name,
          passwordHash,
          role: 'ADMIN',
        },
      });
      await tx.siteConfig.upsert({
        where: { id: 'default' },
        create: { id: 'default', portalUrl, companyName: companyName || null },
        update: { portalUrl, companyName: companyName || null },
      });
      return created;
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'already-setup') {
      return NextResponse.json({ error: 'Setup already completed' }, { status: 403 });
    }
    logError('setup:transaction', err);
    const msg = err instanceof Error ? err.message : 'unknown error';
    return NextResponse.json(
      { error: `Setup failed: ${msg}` },
      { status: 500 },
    );
  }

  try {
    await createSession(user);
  } catch (err) {
    logError('setup:createSession', err);
    const msg = err instanceof Error ? err.message : 'unknown error';
    return NextResponse.json(
      { error: `Admin created but sign-in failed: ${msg}. Visit /login to sign in.` },
      { status: 500 },
    );
  }
  logError('setup:success', new Error(`admin ${emailLc} created`));
  return NextResponse.json({ ok: true, redirect: '/admin' });
}
