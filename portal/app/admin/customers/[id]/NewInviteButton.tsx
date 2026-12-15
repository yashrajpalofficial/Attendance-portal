'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/icons';

export function NewInviteButton({ customerId }: { customerId: string }) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ inviteUrl: string; oneTimeKey: string } | null>(null);
  const router = useRouter();

  async function issue() {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/customers/${customerId}/invites`, { method: 'POST' });
      if (!res.ok) throw new Error();
      setResult(await res.json());
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
  }

  return (
    <>
      <button className="btn-secondary" onClick={issue} disabled={pending}>
        <Icons.Plus className="w-4 h-4" />
        {pending ? 'Issuing…' : 'New invite link'}
      </button>
      {result && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 grid place-items-center p-4"
          onClick={() => setResult(null)}>
          <div className="card w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">New invite generated</h2>
            <div className="space-y-3 mt-4">
              <div>
                <label className="label">Invite URL</label>
                <div className="flex gap-2">
                  <input readOnly className="input font-mono text-xs" value={result.inviteUrl} />
                  <button className="btn-secondary" onClick={() => copy(result.inviteUrl)}>
                    <Icons.Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="label">One-time key</label>
                <div className="flex gap-2">
                  <input readOnly className="input font-mono tracking-widest text-center" value={result.oneTimeKey} />
                  <button className="btn-secondary" onClick={() => copy(result.oneTimeKey)}>
                    <Icons.Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
            <div className="flex justify-end mt-6">
              <button className="btn-primary" onClick={() => setResult(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
