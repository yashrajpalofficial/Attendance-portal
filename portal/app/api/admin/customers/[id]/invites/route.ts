import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { randomId, readableKey } from '@/lib/ids';
import { audit } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;

  const customer = await db.customer.findUnique({ where: { id } });
  if (!customer) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const token = randomId(24);
  const oneTimeKey = readableKey(4, 4);
  const invite = await db.inviteToken.create({
    data: {
      token,
      oneTimeKey,
      customerId: id,
      createdById: admin.id,
      expiresAt: new Date(Date.now() + 72 * 3600_000),
    },
  });

  await audit({
    userId: admin.id,
    customerId: id,
    action: 'invite.created',
    targetType: 'InviteToken',
    targetId: invite.id,
  });

  const base = process.env.NEXT_PUBLIC_PORTAL_URL ?? new URL(req.url).origin;
  return NextResponse.json({
    inviteUrl: `${base}/invite/${token}?k=${encodeURIComponent(oneTimeKey)}`,
    oneTimeKey,
    expiresAt: invite.expiresAt,
  });
}
