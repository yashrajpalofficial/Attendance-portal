import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { NotificationDesigner } from './NotificationDesigner';

export const dynamic = 'force-dynamic';

export default async function AdminNotificationsPage() {
  await requireAdmin();
  const [customers, recent] = await Promise.all([
    db.customer.findMany({ orderBy: { name: 'asc' } }),
    db.notification.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: true, customer: true },
    }),
  ]);

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      <div>
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <p className="text-sm text-slate-500">
          Design and send notifications. Preview appears in real time; choose where each one lands —
          in-app, browser push, or silently to the desktop agent.
        </p>
      </div>
      <NotificationDesigner customers={customers.map((c) => ({ id: c.id, name: c.name }))} />
      <div className="card">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Recently sent
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recent.length === 0 && (
            <div className="px-5 py-8 text-sm text-slate-500 text-center">Nothing sent yet.</div>
          )}
          {recent.map((n) => (
            <div key={n.id} className="px-5 py-3 text-sm flex items-center gap-4">
              <div className="w-40 text-xs text-slate-500">
                {new Date(n.createdAt).toLocaleString()}
              </div>
              <div className="font-medium">{n.title}</div>
              <div className="text-slate-500 truncate flex-1">{n.body}</div>
              <div className="text-xs text-slate-500">
                {n.user?.displayName ?? n.customer?.name ?? '—'} · {n.channel}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
