'use client';
import { useState } from 'react';

export function MailSettingsForm({
  initialGithubLogin,
  initialMailPref,
  mailConfigured,
}: {
  initialGithubLogin: string;
  initialMailPref: 'NONE' | 'MENTIONS' | 'ALL';
  mailConfigured: boolean;
}) {
  const [githubLogin, setGithubLogin] = useState(initialGithubLogin);
  const [mailPref, setMailPref] = useState<'NONE' | 'MENTIONS' | 'ALL'>(initialMailPref);
  const [status, setStatus] = useState<string | null>(null);
  const [testTo, setTestTo] = useState(initialGithubLogin);

  async function save() {
    setStatus(null);
    const res = await fetch('/api/admin/me/github', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ githubLogin: githubLogin || null, mailPref }),
    });
    setStatus(res.ok ? 'Saved.' : 'Save failed.');
  }

  async function testMail() {
    setStatus(null);
    const res = await fetch('/api/admin/mail/test', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: testTo }),
    });
    const data = await res.json();
    if (res.ok && data.ok) setStatus(`Mail queued — GitHub issue #${data.issueNumber}. Check the recipient's inbox.`);
    else setStatus(data.error ?? 'Test send failed.');
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-semibold">Mail notifications</div>
          <div className="text-xs text-slate-500 mt-1">
            CloudWorks sends staff emails through the GitHub Issues API — no SMTP, no domain
            required. You must be a member or outside collaborator of the mailer repo to receive
            them. Customers never receive these emails (customers get in-app + Web Push + agent
            notifications instead).
          </div>
        </div>
        <div className="text-xs">
          {mailConfigured ? (
            <span className="badge bg-emerald-100 text-emerald-700">Transport ready</span>
          ) : (
            <span className="badge bg-amber-100 text-amber-700">Not configured</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="label">Your GitHub username</label>
          <input className="input" placeholder="your-github-login (without @)"
            value={githubLogin} onChange={(e) => setGithubLogin(e.target.value)} />
        </div>
        <div>
          <label className="label">Email me</label>
          <select className="input" value={mailPref} onChange={(e) => setMailPref(e.target.value as typeof mailPref)}>
            <option value="NONE">Never — in-app only</option>
            <option value="MENTIONS">Only for assigned tickets + urgent events</option>
            <option value="ALL">For every ticket and agent event</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button className="btn-primary" onClick={save}>Save preferences</button>
        {mailConfigured && (
          <div className="flex items-center gap-2">
            <input className="input h-9 w-56" placeholder="github login to test"
              value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <button className="btn-secondary h-9" onClick={testMail} disabled={!testTo}>
              Send test mail
            </button>
          </div>
        )}
      </div>

      {status && <div className="text-sm text-slate-600">{status}</div>}

      {!mailConfigured && (
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs p-3 space-y-1">
          <div className="font-semibold">Configure the mailer</div>
          <div>1. Create a new private GitHub repo you own, e.g. <span className="font-mono">yourname/cloudworks-mail</span>.</div>
          <div>2. Invite every staff member who should receive emails as a collaborator.</div>
          <div>3. In your account settings, make a fine-grained personal access token with{' '}
            <span className="font-mono">Issues: Read and write</span> scope, limited to that repo only.</div>
          <div>4. On Vercel (or your host), set two env vars — they stay server-side, never exposed:</div>
          <div className="font-mono pl-4">
            GITHUB_MAIL_REPO = &quot;owner/repo&quot;<br />
            GITHUB_MAIL_TOKEN = &quot;github_pat_…&quot;
          </div>
        </div>
      )}
    </div>
  );
}
