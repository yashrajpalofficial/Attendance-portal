import Link from 'next/link';
import { requireCustomer } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function PortalHome() {
  const me = await requireCustomer();

  const [tickets, notifications, agent] = await Promise.all([
    db.supportTicket.findMany({
      where: { requesterId: me.id },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    }),
    db.notification.findMany({
      where: { userId: me.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    db.desktopAgent.findFirst({
      where: { customerId: me.customerId ?? '' },
      orderBy: { lastHeartbeat: 'desc' },
    }),
  ]);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome back, {me.displayName.split(' ')[0]}</h1>
        <p className="text-sm text-slate-500">Everything you need to get support in one place.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Link href="/portal/tickets/new" className="card p-5 hover:shadow-md transition">
          <div className="text-xs text-slate-500 uppercase">Need help?</div>
          <div className="text-lg font-semibold mt-1">Raise a support ticket</div>
          <div className="text-xs text-slate-500 mt-1">Describe the problem and we'll pick it up.</div>
        </Link>
        <Link href="/portal/chat" className="card p-5 hover:shadow-md transition">
          <div className="text-xs text-slate-500 uppercase">Quick question?</div>
          <div className="text-lg font-semibold mt-1">Chat with support</div>
          <div className="text-xs text-slate-500 mt-1">Real-time messaging with your team.</div>
        </Link>
        <Link href="/portal/download" className="card p-5 hover:shadow-md transition">
          <div className="text-xs text-slate-500 uppercase">
            {agent ? 'Agent installed' : 'For remote assistance'}
          </div>
          <div className="text-lg font-semibold mt-1">
            {agent ? agent.hostname : 'Download the desktop agent'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {agent
              ? `Status: ${agent.status}`
              : 'Let us help you by securely viewing your screen.'}
          </div>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="text-sm font-semibold">Your tickets</div>
            <Link href="/portal/tickets" className="text-xs text-brand-600 hover:underline">
              View all →
            </Link>
          </div>
          {tickets.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-500 text-center">No tickets yet.</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {tickets.map((t) => (
                <li key={t.id} className="px-5 py-3">
                  <Link href={`/portal/tickets/${t.id}`} className="block hover:text-brand-600">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">#{t.number}</span>
                      <span className="font-medium truncate">{t.subject}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {t.status} · updated {new Date(t.updatedAt).toLocaleString()}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="text-sm font-semibold">Recent notifications</div>
            <Link href="/portal/notifications" className="text-xs text-brand-600 hover:underline">
              View all →
            </Link>
          </div>
          {notifications.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-500 text-center">No notifications.</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <li key={n.id} className="px-5 py-3">
                  <div className="font-medium text-sm">{n.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
