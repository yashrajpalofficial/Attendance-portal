'use client';
import { useState } from 'react';

export function SetupForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [portalUrl, setPortalUrl] = useState(
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [companyName, setCompanyName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (password.length < 10) {
      setErr('Password must be at least 10 characters (mix letters and digits).');
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErr('Password must contain at least one letter AND one digit.');
      return;
    }
    setSubmitting(true);
    let res: Response;
    try {
      res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, password, portalUrl, companyName }),
        credentials: 'same-origin',
      });
    } catch (netErr) {
      setSubmitting(false);
      setErr(`Network error: ${(netErr as Error).message || netErr}`);
      return;
    }
    const data = await res.json().catch(() => ({ error: `Setup failed (HTTP ${res.status})` }));
    setSubmitting(false);
    if (!res.ok) {
      setErr(data.error || `Setup failed (HTTP ${res.status})`);
      return;
    }
    // Full page load so the newly-set cookie is read fresh server-side.
    window.location.href = data.redirect || '/admin';
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Your name" value={name} onChange={setName} placeholder="Jane Doe" required />
      <Field label="Admin email" value={email} onChange={setEmail}
        type="email" placeholder="you@example.com" required
        hint="Used only to sign in. No emails are sent from it." />
      <Field label="Password" value={password} onChange={setPassword}
        type="password" placeholder="At least 10 characters" required
        hint="Pick something long. Store it in a password manager." />
      <Field label="Portal URL" value={portalUrl} onChange={setPortalUrl}
        placeholder="https://support.yourcompany.com"
        hint="The URL customers will visit. Used in invite links and the agent installer." />
      <Field label="Company name (optional)" value={companyName} onChange={setCompanyName}
        placeholder="Acme Inc." />

      {err && <div className="text-sm text-rose-600">{err}</div>}

      <button type="submit" disabled={submitting} className="btn-primary w-full justify-center">
        {submitting ? 'Setting up…' : 'Create admin & sign in'}
      </button>
    </form>
  );
}

function Field(props: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; placeholder?: string; required?: boolean; hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{props.label}</span>
      <input
        className="input mt-1"
        type={props.type || 'text'}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        required={props.required}
        autoComplete="off"
      />
      {props.hint && <span className="text-xs text-slate-500 mt-1 block">{props.hint}</span>}
    </label>
  );
}
