import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { createSession, hashPassword } from '@/lib/auth';
import { constantTimeEquals } from '@/lib/ids';
import { audit } from '@/lib/audit';
import { rateLimit, rateLimitResponse, ipFromHeaders } from '@/lib/rate-limit';

const Body = z.object({
  token: z.string().min(4),
  key: z.string().min(4),
  email: z.string().email(),
  displayName: z.string().min(1).max(100),
  password: z.string().min(10).max(200),
});

export async function POST(req: Request) {
  const ip = ipFromHeaders(req.headers);
  const rl = rateLimit(`invite:${ip}`, { max: 20, windowMs: 60_000 });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterMs);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { token, key, email, displayName, password } = parsed.data;

  // Per-token guess-rate — a bad actor who has the URL but not the key
  // only gets a few tries before being throttled.
  const tokenRl = rateLimit(`invite:token:${token}`, { max: 5, windowMs: 10 * 60_000 });
  if (!tokenRl.ok) return rateLimitResponse(tokenRl.retryAfterMs);

  const invite = await db.inviteToken.findUnique({
    where: { token },
    include: { customer: true },
  });
  if (!invite) return NextResponse.json({ error: 'Invalid invite.' }, { status: 404 });
  if (invite.expiresAt < new Date())
    return NextResponse.json({ error: 'Invite expired.' }, { status: 410 });
  if (invite.uses >= invite.maxUses)
    return NextResponse.json({ error: 'Invite already used.' }, { status: 410 });
  if (!constantTimeEquals(invite.oneTimeKey, key))
    return NextResponse.json({ error: 'Invalid one-time key.' }, { status: 401 });

  const lowered = email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email: lowered } });
  if (existing) {
    return NextResponse.json(
      { error: 'An account with that email already exists. Sign in instead.' },
      { status: 409 },
    );
  }

  const passwordHash = await hashPassword(password);
  const ip = req.headers.get('x-forwarded-for') ?? undefined;

  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email: lowered,
        displayName,
        role: 'CUSTOMER',
        passwordHash,
        customerId: invite.customerId,
      },
    });
    await tx.inviteToken.update({
      where: { id: invite.id },
      data: { uses: { increment: 1 }, consumedAt: new Date(), consumedByIp: ip },
    });
    await tx.customer.update({
      where: { id: invite.customerId },
      data: { status: invite.permanent ? 'PERMANENT' : 'ACTIVE' },
    });
    return u;
  });

  await createSession(user, { ip, userAgent: req.headers.get('user-agent') ?? undefined });
  await audit({
    userId: user.id,
    customerId: invite.customerId,
    action: 'invite.redeemed',
    targetType: 'InviteToken',
    targetId: invite.id,
    ip,
  });

  return NextResponse.json({ ok: true });
}
