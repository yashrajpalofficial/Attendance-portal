'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { SupportTicket, User } from '@prisma/client';

export function TicketStatusControls({
  ticket,
  staff,
}: {
  ticket: SupportTicket;
  staff: Pick<User, 'id' | 'displayName'>[];
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  function update(patch: Record<string, unknown>) {
    start(async () => {
      await fetch(`/api/admin/tickets/${ticket.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      router.refresh();
    });
  }

  return (
    <div className="card p-4 flex flex-wrap items-center gap-3">
      <div>
        <label className="label mb-0 text-xs">Status</label>
        <select
          className="input h-9 text-sm"
          value={ticket.status}
          onChange={(e) => update({ status: e.target.value })}
          disabled={pending}
        >
          <option value="OPEN">Open</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="WAITING_CUSTOMER">Waiting on customer</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>
      <div>
        <label className="label mb-0 text-xs">Priority</label>
        <select
          className="input h-9 text-sm"
          value={ticket.priority}
          onChange={(e) => update({ priority: e.target.value })}
          disabled={pending}
        >
          <option value="LOW">Low</option>
          <option value="NORMAL">Normal</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </select>
      </div>
      <div>
        <label className="label mb-0 text-xs">Assignee</label>
        <select
          className="input h-9 text-sm"
          value={ticket.assigneeId ?? ''}
          onChange={(e) => update({ assigneeId: e.target.value || null })}
          disabled={pending}
        >
          <option value="">Unassigned</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>{s.displayName}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
