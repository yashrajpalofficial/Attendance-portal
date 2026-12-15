import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { STATUS_CLS, STATUS_LABEL, PRIORITY_CLS } from '@/lib/tickets';
import { TicketReply } from '@/components/TicketReply';
import { TicketStatusControls } from './TicketStatusControls';

export const dynamic = 'force-dynamic';

export default async function AdminTicketDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const ticket = await db.supportTicket.findUnique({
    where: { id },
    include: {
      customer: true,
      requester: true,
      assignee: true,
      messages: { orderBy: { createdAt: 'asc' }, include: { author: true } },
    },
  });
  if (!ticket) notFound();

  const staff = await db.user.findMany({
    where: { role: { in: ['ADMIN', 'AGENT'] } },
    orderBy: { displayName: 'asc' },
    // Never ship passwordHash, session tokens, or other sensitive
    // fields through the HTML payload of a server-to-client boundary.
    select: { id: true, displayName: true, email: true, role: true, avatarUrl: true },
  });

  return (
    <div className="p-6 max-w-5xl space-y-6">
      <div>
        <Link href="/admin/tickets" className="text-sm text-slate-500 hover:text-brand-600">
          ← All tickets
        </Link>
      </div>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs font-mono text-slate-500">
            Ticket #{ticket.number} · {ticket.customer.name}
          </div>
          <h1 className="text-2xl font-semibold mt-1">{ticket.subject}</h1>
          <div className="text-sm text-slate-500 mt-1">
            Raised by {ticket.requester.displayName} ({ticket.requester.email})
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`badge ${STATUS_CLS[ticket.status]}`}>{STATUS_LABEL[ticket.status]}</span>
          <span className={`badge ${PRIORITY_CLS[ticket.priority]}`}>{ticket.priority}</span>
        </div>
      </div>

      <TicketStatusControls ticket={ticket} staff={staff} />

      <div className="card p-5">
        <div className="text-xs text-slate-500">
          {ticket.requester.displayName} · {new Date(ticket.createdAt).toLocaleString()}
        </div>
        <div className="mt-2 whitespace-pre-wrap text-sm">{ticket.description}</div>
      </div>

      {ticket.messages.map((m) => (
        <div
          key={m.id}
          className={`card p-5 ${m.internal ? 'bg-amber-50/70 border-amber-200' : ''}`}
        >
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span>{m.author.displayName}</span>
            {m.author.role !== 'CUSTOMER' && (
              <span className="badge bg-brand-100 text-brand-700">Support</span>
            )}
            {m.internal && <span className="badge bg-amber-100 text-amber-700">Internal</span>}
            <span>· {new Date(m.createdAt).toLocaleString()}</span>
          </div>
          <div className="mt-2 whitespace-pre-wrap text-sm">{m.body}</div>
        </div>
      ))}

      <TicketReply ticketId={ticket.id} allowInternal />
    </div>
  );
}
