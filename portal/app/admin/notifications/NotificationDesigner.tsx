'use client';
import { useState } from 'react';
import { cn } from '@/lib/cn';

type Severity = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
type Channel = 'IN_APP' | 'PUSH' | 'AGENT_SILENT' | 'AGENT_TOAST';

const PRESETS: { name: string; patch: Partial<State> }[] = [
  {
    name: 'Maintenance notice',
    patch: {
      title: 'Scheduled maintenance tonight',
      body: 'We\'ll be upgrading the portal from 10pm–11pm PT. Short service interruption expected.',
      severity: 'WARNING',
      channel: 'AGENT_TOAST',
      icon: '🛠️', accent: '#f59e0b', badgeText: 'MAINT',
    },
  },
  {
    name: 'New feature',
    patch: {
      title: 'Introducing file sharing',
      body: 'You can now share files directly with your support team from the Files page.',
      severity: 'INFO',
      channel: 'IN_APP',
      icon: '✨', accent: '#6366f1', badgeText: 'NEW',
    },
  },
  {
    name: 'Agent update (silent)',
    patch: {
      title: 'Agent updated to 1.2.3',
      body: 'Your remote-support agent was updated in the background. No action needed.',
      severity: 'INFO',
      channel: 'AGENT_SILENT',
      icon: '✅', accent: '#10b981', badgeText: 'UPDATE',
    },
  },
];

interface State {
  title: string;
  body: string;
  severity: Severity;
  channel: Channel;
  icon: string;
  accent: string;
  badgeText: string;
  linkLabel: string;
  linkHref: string;
  target: 'customer' | 'all-admins';
  customerId: string;
}

export function NotificationDesigner({ customers }: { customers: { id: string; name: string }[] }) {
  const [s, setS] = useState<State>({
    title: '', body: '', severity: 'INFO', channel: 'IN_APP',
    icon: '', accent: '#6366f1', badgeText: '',
    linkLabel: '', linkHref: '',
    target: 'customer',
    customerId: customers[0]?.id ?? '',
  });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  function set<K extends keyof State>(key: K, value: State[K]) {
    setS((cur) => ({ ...cur, [key]: value }));
  }

  async function send() {
    setSent(null);
    setSending(true);
    try {
      const style: Record<string, unknown> = {};
      if (s.icon) style.icon = s.icon;
      if (s.accent) style.accentColor = s.accent;
      if (s.badgeText) style.badgeText = s.badgeText;
      if (s.linkLabel && s.linkHref) style.actions = [{ label: s.linkLabel, href: s.linkHref }];
      if (s.channel === 'AGENT_SILENT') style.silent = true;

      const body: Record<string, unknown> = {
        title: s.title, body: s.body,
        severity: s.severity, channel: s.channel,
        style,
      };
      if (s.linkHref) body.linkUrl = s.linkHref;
      if (s.target === 'customer' && s.customerId) body.customerId = s.customerId;

      const res = await fetch('/api/notifications', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed');
      setSent(`Delivered to ${data.delivered} recipient(s).`);
    } catch (e) {
      setSent(e instanceof Error ? e.message : 'Send failed');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <div className="lg:col-span-3 card p-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.name} className="btn-secondary h-8 px-3 text-xs"
              onClick={() => setS((cur) => ({ ...cur, ...p.patch }))}>
              {p.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Title</label>
            <input className="input" value={s.title} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div>
            <label className="label">Badge text (optional)</label>
            <input className="input" maxLength={10} value={s.badgeText}
              onChange={(e) => set('badgeText', e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Body</label>
          <textarea className="textarea min-h-[100px]" value={s.body}
            onChange={(e) => set('body', e.target.value)} />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">Icon (emoji)</label>
            <input className="input text-center text-xl" value={s.icon}
              onChange={(e) => set('icon', e.target.value)} />
          </div>
          <div>
            <label className="label">Accent colour</label>
            <input type="color" className="input h-10 p-1" value={s.accent}
              onChange={(e) => set('accent', e.target.value)} />
          </div>
          <div>
            <label className="label">Severity</label>
            <select className="input" value={s.severity} onChange={(e) => set('severity', e.target.value as Severity)}>
              <option value="INFO">Info</option>
              <option value="SUCCESS">Success</option>
              <option value="WARNING">Warning</option>
              <option value="ERROR">Error</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Link label (optional)</label>
            <input className="input" value={s.linkLabel} onChange={(e) => set('linkLabel', e.target.value)} />
          </div>
          <div>
            <label className="label">Link URL</label>
            <input className="input" value={s.linkHref} onChange={(e) => set('linkHref', e.target.value)}
              placeholder="https://…" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Deliver via</label>
            <select className="input" value={s.channel} onChange={(e) => set('channel', e.target.value as Channel)}>
              <option value="IN_APP">In-app only (notification panel)</option>
              <option value="PUSH">Web Push (browser)</option>
              <option value="AGENT_SILENT">Desktop agent — silent (no popup)</option>
              <option value="AGENT_TOAST">Desktop agent — native toast</option>
            </select>
          </div>
          <div>
            <label className="label">Audience</label>
            <select className="input" value={s.target} onChange={(e) => set('target', e.target.value as 'customer' | 'all-admins')}>
              <option value="customer">A customer</option>
              <option value="all-admins">All admins/agents</option>
            </select>
          </div>
        </div>
        {s.target === 'customer' && (
          <div>
            <label className="label">Customer</label>
            <select className="input" value={s.customerId} onChange={(e) => set('customerId', e.target.value)}>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}

        {sent && <div className="text-sm text-emerald-600">{sent}</div>}
        <div className="flex justify-end">
          <button className="btn-primary" onClick={send} disabled={sending || !s.title || !s.body}>
            {sending ? 'Sending…' : 'Send notification'}
          </button>
        </div>
      </div>

      <aside className="lg:col-span-2 space-y-4">
        <div className="text-xs uppercase tracking-wider text-slate-500">Live preview</div>
        <Preview s={s} variant="panel" />
        <Preview s={s} variant="toast" />
      </aside>
    </div>
  );
}

function Preview({ s, variant }: { s: State; variant: 'panel' | 'toast' }) {
  const SEV_BG: Record<Severity, string> = {
    INFO: 'bg-brand-50', SUCCESS: 'bg-emerald-50',
    WARNING: 'bg-amber-50', ERROR: 'bg-rose-50',
  };

  return (
    <div>
      <div className="text-[11px] text-slate-500 mb-1 uppercase tracking-wider">
        {variant === 'panel' ? 'In-app panel' : 'Desktop toast'}
      </div>
      <div className={cn(
        'rounded-xl shadow-md border-l-4 p-4',
        variant === 'panel' ? SEV_BG[s.severity] : 'bg-slate-900 text-white',
      )} style={{ borderLeftColor: s.accent || '#6366f1' }}>
        <div className="flex items-start gap-3">
          {s.icon && <div className="text-2xl leading-none">{s.icon}</div>}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <div className="font-semibold text-sm">{s.title || 'Preview title'}</div>
              {s.badgeText && (
                <span className={cn('badge text-[10px]',
                  variant === 'panel' ? 'bg-slate-200 text-slate-800' : 'bg-white/20 text-white')}>
                  {s.badgeText}
                </span>
              )}
            </div>
            <div className="text-xs opacity-90 mt-1 whitespace-pre-wrap">
              {s.body || 'The notification body goes here.'}
            </div>
            {s.linkLabel && s.linkHref && (
              <button className={cn(
                'mt-2 text-xs underline',
                variant === 'panel' ? 'text-brand-700' : 'text-white/90',
              )}>
                {s.linkLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
