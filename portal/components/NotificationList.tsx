'use client';
import { useState } from 'react';
import { cn } from '@/lib/cn';

interface Item {
  id: string; title: string; body: string; severity: string;
  linkUrl?: string | null; style: Record<string, unknown> | null;
  readAt: string | null; createdAt: string;
}

const SEVERITY_CLS: Record<string, string> = {
  INFO: 'border-brand-500 bg-brand-50 text-brand-900',
  SUCCESS: 'border-emerald-500 bg-emerald-50 text-emerald-900',
  WARNING: 'border-amber-500 bg-amber-50 text-amber-900',
  ERROR: 'border-rose-500 bg-rose-50 text-rose-900',
};

export function NotificationList({ items }: { items: Item[] }) {
  const [state, setState] = useState(items);

  async function markRead(id: string) {
    await fetch(`/api/notifications/${id}`, { method: 'POST' });
    setState((cur) => cur.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
  }

  if (state.length === 0) {
    return (
      <div className="card p-10 text-center text-sm text-slate-500">
        No notifications yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {state.map((n) => {
        const style = (n.style ?? {}) as { accentColor?: string; icon?: string; badgeText?: string; actions?: { label: string; href?: string }[] };
        const accent = style.accentColor;
        return (
          <div
            key={n.id}
            className={cn(
              'card border-l-4 p-4',
              SEVERITY_CLS[n.severity] ?? 'border-slate-300',
              !n.readAt && 'ring-1 ring-brand-500/20',
            )}
            style={accent ? { borderLeftColor: accent } : undefined}
          >
            <div className="flex items-start gap-3">
              {style.icon && <div className="text-2xl leading-none">{style.icon}</div>}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="font-semibold text-sm">{n.title}</div>
                  {style.badgeText && (
                    <span className="badge bg-slate-200 text-slate-800 text-[10px]">
                      {style.badgeText}
                    </span>
                  )}
                  {!n.readAt && <span className="w-2 h-2 rounded-full bg-brand-500 ml-auto" />}
                </div>
                <div className="text-sm mt-1 opacity-90 whitespace-pre-wrap">{n.body}</div>
                <div className="mt-2 flex items-center gap-2">
                  {style.actions?.map((a, i) => (
                    <a key={i} href={a.href ?? '#'} className="btn-secondary h-8 px-3 text-xs">
                      {a.label}
                    </a>
                  ))}
                  {n.linkUrl && (
                    <a href={n.linkUrl} className="text-xs text-brand-700 hover:underline">
                      Open link →
                    </a>
                  )}
                  <span className="text-[11px] text-slate-500 ml-auto">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                  {!n.readAt && (
                    <button className="text-[11px] text-slate-500 hover:text-brand-700" onClick={() => markRead(n.id)}>
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
