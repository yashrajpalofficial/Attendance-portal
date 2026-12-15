'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function AcceptForm({ token, prefilledKey }: { token: string; prefilledKey: string }) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [key, setKey] = useState(prefilledKey);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    start(async () => {
      const res = await fetch('/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, key, email, displayName, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: 'Could not redeem invite.' }));
        setError(data.error ?? 'Could not redeem invite.');
        return;
      }
      router.push('/portal');
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label">One-time key</label>
        <input className="input font-mono tracking-wider" required
          value={key} onChange={(e) => setKey(e.target.value.toUpperCase())}
          placeholder="A4KP-9N3R-X2FD-8M7Q" />
      </div>
      <div>
        <label className="label">Your name</label>
        <input className="input" required value={displayName}
          onChange={(e) => setDisplayName(e.target.value)} />
      </div>
      <div>
        <label className="label">Email</label>
        <input type="email" className="input" required value={email}
          onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Password</label>
          <input type="password" className="input" required value={password} minLength={10}
            onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <label className="label">Confirm</label>
          <input type="password" className="input" required value={confirm}
            onChange={(e) => setConfirm(e.target.value)} />
        </div>
      </div>
      {error && <div className="text-sm text-rose-600">{error}</div>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? 'Creating your account…' : 'Create account & sign in'}
      </button>
    </form>
  );
}
