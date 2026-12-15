import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { createSession, verifyPassword } from '@/lib/auth';
import { audit } from '@/lib/audit';

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { email, password } = parsed.data;

  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.passwordHash || user.disabled) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    await audit({
      userId: user.id,
      action: 'auth.login.failed',
      ip: req.headers.get('x-forwarded-for') ?? undefined,
    });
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
