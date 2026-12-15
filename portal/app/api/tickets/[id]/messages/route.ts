import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { mailTicketUpdate } from '@/lib/mail';

const Body = z.object({
  body: z.string().min(1).max(10_000),
  internal: z.boolean().default(false),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const { body, internal } = parsed.data;

  const ticket = await db.supportTicket.findUnique({ where: { id } });
  if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Permission: customers can only reply to their own tickets, and never post internal notes.
  if (user.role === 'CUSTOMER') {
    if (ticket.requesterId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (internal) {
      return NextResponse.json({ error: 'Cannot post internal note' }, { status: 403 });
    }
  }

  const message = await db.ticketMessage.create({
    data: { ticketId: id, authorId: user.id, body, internal },
  });

  // Advance status.
  let newStatus = ticket.status;
  if (user.role === 'CUSTOMER') {
    if (ticket.status === 'WAITING_CUSTOMER' || ticket.status === 'RESOLVED') {
      newStatus = 'OPEN';
    }
  } else {
    if (ticket.status === 'OPEN') newStatus = 'IN_PROGRESS';
    if (!internal) newStatus = 'WAITING_CUSTOMER';
  }
  await db.supportTicket.update({
    where: { id },
    data: { status: newStatus, updatedAt: new Date() },
  });

  await audit({
    userId: user.id,
    customerId: ticket.customerId,
    action: 'ticket.message.created',
    targetType: 'SupportTicket',
    targetId: id,
    payload: { internal, newStatus },
  });

  // Mail the assignee if staff, when a reply lands (never on internal
  // notes to avoid noise; never emails customers).
  try {
    if (!internal && user.role === 'CUSTOMER' && ticket.assigneeId) {
      const assignee = await db.user.findUnique({
        where: { id: ticket.assigneeId },
        include: { customer: true },
      });
      const customer = await db.customer.findUnique({ where: { id: ticket.customerId } });
      if (assignee?.githubLogin && customer) {
        const portalBase = process.env.NEXT_PUBLIC_PORTAL_URL ?? new URL(req.url).origin;
        await mailTicketUpdate({
          assigneeGitHubLogin: assignee.githubLogin,
          ticketNumber: ticket.number,
          subject: ticket.subject,
          customerName: customer.name,
          authorName: user.displayName,
          body,
          ticketUrl: `${portalBase}/admin/tickets/${id}`,
        });
      }
    }
  } catch {}

  return NextResponse.json({ id: message.id });
}
