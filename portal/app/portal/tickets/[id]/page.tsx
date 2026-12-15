import { notFound } from 'next/navigation';
import { requireCustomer } from '@/lib/auth';
import { db } from '@/lib/db';
import { STATUS_CLS, STATUS_LABEL, PRIORITY_CLS } from '@/lib/tickets';
import { TicketReply } from '@/components/TicketReply';

export const dynamic = 'force-dynamic';

export default async function CustomerTicketDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await requireCustomer();
  const { id } = await params;
  const ticket = await db.supportTicket.findFirst({
    where: { id, requesterId: me.id },
    include: {
      messages: {
        where: { internal: false },
        orderBy: { createdAt: 'asc' },
        include: { author: true },
      },
      assignee: true,
    },
  });
  if (!ticket) notFound();

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-slate-500">Ticket #{ticket.number}</div>
          <h1 className="text-2xl font-semibold mt-1">{ticket.subject}</h1>
          <div className="flex items-center gap-2 mt-3">
            <span className={`badge ${STATUS_CLS[ticket.status]}`}>{STATUS_LABEL[ticket.status]}</span>
            <span className={`badge ${PRIORITY_CLS[ticket.priority]}`}>{ticket.priority}</span>
            {ticket.assignee && (
              <span className="text-xs text-slate-500">
                Assigned to {ticket.assignee.displayName}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="text-xs text-slate-500">You · {new Date(ticket.createdAt).toLocaleString()}</div>
        <div className="mt-2 whitespace-pre-wrap text-sm">{ticket.description}</div>
      </div>

      {ticket.messages.map((m) => (
        <div key={m.id} className="card p-5">
          <div className="text-xs text-slate-500">
            {m.author.displayName}
            {m.author.role !== 'CUSTOMER' && (
              <span className="ml-2 badge bg-brand-100 text-brand-700">Support</span>
            )}
            {' · '}
            {new Date(m.createdAt).toLocaleString()}
          </div>
          <div className="mt-2 whitespace-pre-wrap text-sm">{m.body}</div>
        </div>
      ))}

      {ticket.status !== 'CLOSED' && (
        <TicketReply ticketId={ticket.id} />
      )}
    </div>
  );
}
