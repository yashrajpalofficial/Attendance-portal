'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export default function NewTicket() {
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject, description, priority }),
      });
      if (!res.ok) {
        setError((await res.json()).error ?? 'Failed to create ticket.');
        return;
      }
      const { id } = await res.json();
      router.push(`/portal/tickets/${id}`);
    });
  }

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">New support ticket</h1>
      <p className="text-sm text-slate-500 mt-1">
        Tell us what's going on. The more detail the better.
      </p>
      <form onSubmit={submit} className="card p-6 mt-6 space-y-4">
        <div>
          <label className="label">Subject</label>
          <input className="input" required value={subject}
            onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label className="label">Priority</label>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="LOW">Low</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent — I'm blocked</option>
          </select>
        </div>
        <div>
          <label className="label">Describe the problem</label>
          <textarea className="textarea min-h-[200px]" required value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What happened? What did you expect? Steps to reproduce, screenshots, error messages…" />
        </div>
        {error && <div className="text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => history.back()}>
            Cancel
          </button>
          <button className="btn-primary" disabled={pending}>
            {pending ? 'Submitting…' : 'Submit ticket'}
          </button>
        </div>
      </form>
    </div>
  );
}
