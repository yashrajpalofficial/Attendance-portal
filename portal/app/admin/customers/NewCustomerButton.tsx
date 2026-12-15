'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/icons';

export function NewCustomerButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [permanent, setPermanent] = useState(false);
  const [expiryHours, setExpiryHours] = useState(72);
  const [result, setResult] = useState<{ inviteUrl: string; oneTimeKey: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/customers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, companyName, permanent, expiryHours }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Failed');
      const data = await res.json();
      setResult({ inviteUrl: data.inviteUrl, oneTimeKey: data.oneTimeKey });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer.');
    } finally {
      setPending(false);
    }
  }

  function reset() {
    setOpen(false);
    setName('');
    setCompanyName('');
    setPermanent(false);
    setExpiryHours(72);
    setResult(null);
    setError(null);
  }

  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>
        <Icons.Plus className="w-4 h-4" />
        Add customer
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm grid place-items-center p-4"
          onClick={reset}>
          <div className="card w-full max-w-lg p-6 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            {!result ? (
              <form onSubmit={submit} className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">New customer</h2>
                  <p className="text-sm text-slate-500">
                    An invite URL with a one-time key will be generated. Share it with the customer.
                  </p>
                </div>
                <div>
                  <label className="label">Customer name</label>
                  <input className="input" required value={name}
                    onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="label">Company (optional)</label>
                  <input className="input" value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Invite expires in</label>
                    <select className="input" value={expiryHours}
                      onChange={(e) => setExpiryHours(Number(e.target.value))}>
                      <option value={24}>24 hours</option>
                      <option value={72}>3 days</option>
                      <option value={168}>7 days</option>
                      <option value={720}>30 days</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-3 mt-7">
                    <input type="checkbox" className="w-4 h-4 rounded"
                      checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
                    <span className="text-sm">Permanent customer</span>
                  </label>
                </div>
                {error && <div className="text-sm text-rose-600">{error}</div>}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>
                  <button className="btn-primary" disabled={pending}>
                    {pending ? 'Creating…' : 'Create & generate link'}
                  </button>
                </div>
              </form>
            ) : (
              <InviteResult
                inviteUrl={result.inviteUrl}
                oneTimeKey={result.oneTimeKey}
                onClose={reset}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function InviteResult({
  inviteUrl, oneTimeKey, onClose,
}: { inviteUrl: string; oneTimeKey: string; onClose: () => void }) {
  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Customer created</h2>
        <p className="text-sm text-slate-500">
          Send this link and key to the customer — they can only redeem it once.
        </p>
      </div>
      <div>
        <label className="label">Invite URL</label>
        <div className="flex gap-2">
          <input readOnly className="input font-mono text-xs" value={inviteUrl} />
          <button className="btn-secondary" onClick={() => copy(inviteUrl)}>
            <Icons.Copy className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div>
        <label className="label">One-time key</label>
        <div className="flex gap-2">
          <input readOnly className="input font-mono tracking-widest text-center" value={oneTimeKey} />
          <button className="btn-secondary" onClick={() => copy(oneTimeKey)}>
            <Icons.Copy className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2">
        Keep the key separately from the URL. For best security, send the link by email and the key
        over a different channel (SMS, phone call, chat).
      </div>
      <div className="flex justify-end">
        <button className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
