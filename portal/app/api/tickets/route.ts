import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { sendMail } from '@/lib/mail';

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

  // Human-friendly ticket number. SQLite can't autoincrement a non-PK
  // column, so we assign it ourselves inside a transaction (max+1).
  const ticket = await db.$transaction(async (tx) => {
    const last = await tx.supportTicket.findFirst({
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const number = (last?.number ?? 0) + 1;
    return tx.supportTicket.create({
      data: { subject, description, priority, customerId, requesterId: user.id, number },
    });
  });

  await audit({
    userId: user.id,
    customerId,
    action: 'ticket.created',
    targetType: 'SupportTicket',
    targetId: ticket.id,
    payload: { subject, priority },
  });

  // Mail staff who have a GitHub login and opt in to "ALL" or any
  // priority above NORMAL. This never emails customers.
  try {
    const staff = await db.user.findMany({
      where: {
        role: { in: ['ADMIN', 'AGENT'] },
        disabled: false,
        githubLogin: { not: null },
        OR: [
          { mailPref: 'ALL' },
          ...(priority === 'HIGH' || priority === 'URGENT' ? [{ mailPref: 'MENTIONS' as const }] : []),
        ],
      },
      select: { githubLogin: true },
    });
    const logins = staff.map((s) => s.githubLogin!).filter(Boolean);
    const portalBase = process.env.NEXT_PUBLIC_PORTAL_URL ?? new URL(req.url).origin;
    if (logins.length > 0) {
      await sendMail({
        to: logins,
        subject: `[Ticket #${ticket.number}] ${subject}`,
        labels: ['new-ticket', `priority:${priority.toLowerCase()}`],
        correlationId: `ticket:${ticket.number}`,
        body: [
          `A new **${priority}** ticket was opened:`,
          '',
          `> ${description.split('\n').slice(0, 10).join('\n> ')}`,
          '',
          `[Open in portal →](${portalBase}/admin/tickets/${ticket.id})`,
        ].join('\n'),
      });
    }
  } catch {}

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
