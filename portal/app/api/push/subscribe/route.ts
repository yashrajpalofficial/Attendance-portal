import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

const Body = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

export async function POST(req: Request) {
  const user = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const { endpoint, keys } = parsed.data;

  await db.pushSubscription.upsert({
    where: { endpoint },
    update: {
      userId: user.id, p256dh: keys.p256dh, auth: keys.auth,
      userAgent: req.headers.get('user-agent') ?? undefined,
    },
    create: {
      userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth,
      userAgent: req.headers.get('user-agent') ?? undefined,
    },
  });
  return NextResponse.json({ ok: true });
}
