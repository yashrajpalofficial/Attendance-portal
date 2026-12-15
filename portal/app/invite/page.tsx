'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export default function InviteGate() {
  const [token, setToken] = useState('');
  const [key, setKey] = useState('');
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(() => {
      router.push(`/invite/${encodeURIComponent(token.trim())}?k=${encodeURIComponent(key.trim())}`);
    });
  }

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-2xl font-semibold mb-1">Redeem invite</h1>
        <p className="text-sm text-slate-500 mb-6">
          Paste the invite link your support team sent you. Or enter the token and one-time key
          separately below.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label" htmlFor="token">Invite token</label>
            <input id="token" className="input" placeholder="e.g. 7mXp3v…" required
              value={token} onChange={(e) => setToken(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="key">One-time key</label>
            <input id="key" className="input font-mono" placeholder="A4KP-9N3R-X2FD-8M7Q" required
              value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} />
          </div>
          {error && <div className="text-sm text-rose-600">{error}</div>}
          <button className="btn-primary w-full" disabled={pending}>
            {pending ? 'Opening…' : 'Continue'}
          </button>
        </form>
      </div>
    </main>
  );
}
