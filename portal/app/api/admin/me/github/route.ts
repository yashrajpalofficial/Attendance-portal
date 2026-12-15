import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';

const Body = z.object({
  githubLogin: z.string().max(100).nullable().transform((s) => s?.replace(/^@/, '').trim() || null),
  mailPref: z.enum(['NONE', 'MENTIONS', 'ALL']),
});

export async function POST(req: Request) {
  const admin = await requireAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  await db.user.update({
    where: { id: admin.id },
    data: { githubLogin: parsed.data.githubLogin, mailPref: parsed.data.mailPref },
  });
  return NextResponse.json({ ok: true });
}
