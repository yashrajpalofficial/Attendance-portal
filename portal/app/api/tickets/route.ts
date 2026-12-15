import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { audit } from '@/lib/audit';

const Body = z.object({
  subject: z.string().min(1).max(200),
  description: z.string().min(1).max(10_000),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  customerId: z.string().optional(), // admin can set; customer always uses their own
});

export async function POST(req: Request) {
  const user = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const { subject, description, priority } = parsed.data;

  const customerId =
    user.role === 'CUSTOMER'
      ? user.customerId
      : parsed.data.customerId;
  if (!customerId) {
    return NextResponse.json({ error: 'customerId required' }, { status: 400 });
  }

  const ticket = await db.supportTicket.create({
    data: {
      subject,
      description,
      priority,
      customerId,
      requesterId: user.id,
    },
  });

  await audit({
    userId: user.id,
    customerId,
    action: 'ticket.created',
    targetType: 'SupportTicket',
    targetId: ticket.id,
    payload: { subject, priority },
  });

  return NextResponse.json({ id: ticket.id, number: ticket.number });
}

export async function GET() {
  const user = await requireUser();
  if (user.role === 'CUSTOMER') {
    const tickets = await db.supportTicket.findMany({
      where: { requesterId: user.id },
      orderBy: { updatedAt: 'desc' },
    });
    return NextResponse.json({ tickets });
  }
  const tickets = await db.supportTicket.findMany({
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });
  return NextResponse.json({ tickets });
}
