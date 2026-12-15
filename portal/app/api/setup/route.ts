// First-run setup wizard API. The GET says whether setup has already been
// completed; the POST creates the first ADMIN user and seeds a SiteConfig
// row. Once a user exists, both endpoints refuse to do anything.
//
// There is NO secret gate here — the ONLY protection is "no user exists yet."
// The same check guards /setup page redirects, so the window where someone
// can land here is the window between `npm start` and whoever opens the
// browser first on the fresh VPS.

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { hashPassword, createSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const n = await db.user.count();
  return NextResponse.json({ done: n > 0 });
}

const Body = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(255),
  password: z.string().min(10).max(200),
  portalUrl: z.string().url().max(500),
  companyName: z.string().min(1).max(200).optional(),
});

export async function POST(req: Request) {
  const n = await db.user.count();
  if (n > 0) {
    return NextResponse.json({ error: 'Setup already completed' }, { status: 403 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }
  const { name, email, password, portalUrl, companyName } = parsed.data;

  const emailLc = email.toLowerCase().trim();
  const user = await db.user.create({
    data: {
      email: emailLc,
      displayName: name,
      passwordHash: await hashPassword(password),
      role: 'ADMIN',
      emailVerifiedAt: new Date(),
    },
  });

  await db.siteConfig.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      portalUrl,
      companyName: companyName || null,
    },
    update: { portalUrl, companyName: companyName || null },
  });

  await createSession(user);
  return NextResponse.json({ ok: true, redirect: '/admin' });
}
