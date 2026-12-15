'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function TicketReply({ ticketId, allowInternal = false }: { ticketId: string; allowInternal?: boolean }) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    start(async () => {
      const res = await fetch(`/api/tickets/${ticketId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body, internal: allowInternal && internal }),
      });
      if (res.ok) {
        setBody('');
        setInternal(false);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={submit} className="card p-5 space-y-3">
      <label className="label">Reply</label>
      <textarea
        className="textarea min-h-[120px]"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write your reply…"
        disabled={pending}
      />
      <div className="flex items-center justify-between">
        {allowInternal ? (
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" className="w-4 h-4" checked={internal}
              onChange={(e) => setInternal(e.target.checked)} />
            Internal note (not visible to customer)
          </label>
        ) : <div />}
        <button className="btn-primary" disabled={pending || !body.trim()}>
          {pending ? 'Sending…' : 'Send reply'}
        </button>
      </div>
    </form>
  );
}
