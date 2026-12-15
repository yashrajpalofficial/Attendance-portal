import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { randomId, readableKey } from '@/lib/ids';
import { audit } from '@/lib/audit';

const Body = z.object({
  name: z.string().min(1).max(200),
  companyName: z.string().max(200).optional().or(z.literal('')),
  permanent: z.boolean().default(false),
  expiryHours: z.number().int().min(1).max(24 * 60),
});

export async function POST(req: Request) {
  const admin = await requireAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { name, companyName, permanent, expiryHours } = parsed.data;

  const token = randomId(24);
  const oneTimeKey = readableKey(4, 4);

  const { customer, invite } = await db.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: { name, companyName: companyName || null, status: 'INVITED' },
    });
    const invite = await tx.inviteToken.create({
      data: {
        token,
        oneTimeKey,
        customerId: customer.id,
        createdById: admin.id,
        permanent,
        expiresAt: new Date(Date.now() + expiryHours * 3600_000),
      },
    });
    return { customer, invite };
  });

  const base = process.env.NEXT_PUBLIC_PORTAL_URL ?? new URL(req.url).origin;
  const inviteUrl = `${base}/invite/${invite.token}?k=${encodeURIComponent(oneTimeKey)}`;

  await audit({
    userId: admin.id,
    customerId: customer.id,
    action: 'customer.created',
    targetType: 'Customer',
    targetId: customer.id,
    payload: { inviteId: invite.id, permanent },
  });

  return NextResponse.json({
    id: customer.id,
    inviteUrl,
    oneTimeKey,
    expiresAt: invite.expiresAt,
  });
}
