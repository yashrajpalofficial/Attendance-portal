'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export default function NewRemoteSession() {
  const search = useSearchParams();
  const router = useRouter();
  const agentId = search.get('agent');
  const [kind, setKind] = useState('VIEW');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agentId) {
      router.replace('/admin/remote');
    }
  }, [agentId, router]);

  async function start() {
    const res = await fetch('/api/remote/sessions', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId, kind }),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? 'Failed');
      return;
    }
    const { id } = await res.json();
    router.push(`/admin/remote/${id}`);
  }

  return (
    <div className="p-6 max-w-2xl">
      <h1 className="text-2xl font-semibold">Start remote session</h1>
      <div className="card p-6 mt-6 space-y-4">
        <div>
          <label className="label">Session type</label>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="VIEW">View screen only</option>
            <option value="CONTROL">View & control (keyboard + mouse)</option>
            <option value="FILE">File transfer only</option>
          </select>
        </div>
        <div className="text-xs text-slate-500">
          The customer will see a consent prompt unless their agent is configured for unattended access.
        </div>
        {error && <div className="text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => router.back()}>Cancel</button>
          <button className="btn-primary" onClick={start}>Request session</button>
        </div>
      </div>
    </div>
  );
}
