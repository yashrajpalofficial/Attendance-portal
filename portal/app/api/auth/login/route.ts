import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { createSession, verifyPassword } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { rateLimit, rateLimitResponse, ipFromHeaders } from '@/lib/rate-limit';

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const ip = ipFromHeaders(req.headers);
  const rl = rateLimit(`login:${ip}`, { max: 10, windowMs: 60_000 });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterMs);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { email, password } = parsed.data;

  // Per-email lockout — stops password-spray from distributed IPs.
  const emailRl = rateLimit(`login:${email.toLowerCase()}`, { max: 10, windowMs: 10 * 60_000 });
  if (!emailRl.ok) return rateLimitResponse(emailRl.retryAfterMs);

  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });

  // Constant-time path against user enumeration: even when the email is
  // not registered, run a bcrypt verify against a fixed dummy hash so
  // the timing doesn't leak which emails exist.
  const DUMMY_HASH = '$2a$12$abcdefghijklmnopqrstuuT4Dx5qjQwYRvQw8lxh7C6rkzJc00000a';
  const hashToCheck = (user && user.passwordHash && !user.disabled) ? user.passwordHash : DUMMY_HASH;
  const ok = await verifyPassword(password, hashToCheck);

  if (!user || !user.passwordHash || user.disabled || !ok) {
    if (user) {
      await audit({
        userId: user.id,
        action: 'auth.login.failed',
        ip: req.headers.get('x-forwarded-for') ?? undefined,
      });
    }
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }

  await createSession(user, {
    ip: req.headers.get('x-forwarded-for') ?? undefined,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });
  await audit({ userId: user.id, action: 'auth.login.success' });

  const redirectTo = user.role === 'CUSTOMER' ? '/portal' : '/admin';
  return NextResponse.json({ redirectTo });
}
