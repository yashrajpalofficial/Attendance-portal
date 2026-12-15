import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function RemoteOverview() {
  await requireAdmin();
  const [agents, active] = await Promise.all([
    db.desktopAgent.findMany({
      orderBy: [{ status: 'asc' }, { hostname: 'asc' }],
      include: { customer: true },
    }),
    db.remoteSession.findMany({
      where: { status: { in: ['REQUESTED', 'AWAITING_CONSENT', 'ACTIVE'] } },
      include: { agent: true, customer: true, operator: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Remote sessions</h1>
        <p className="text-sm text-slate-500">Connect to installed agents and start a remote session.</p>
      </div>

      {active.length > 0 && (
        <div className="card">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            In flight
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {active.map((s) => (
              <div key={s.id} className="px-5 py-3 flex items-center gap-4 text-sm">
                <div className="font-medium flex-1">
                  {s.customer.name} · {s.agent.hostname}
                </div>
                <span className="badge bg-brand-100 text-brand-700">{s.status}</span>
                <span className="badge bg-slate-100 text-slate-700">{s.kind}</span>
                <Link href={`/admin/remote/${s.id}`} className="text-brand-600 hover:underline">
                  Resume →
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-5 py-3">Host</th>
              <th className="text-left px-5 py-3">Customer</th>
              <th className="text-left px-5 py-3">OS</th>
              <th className="text-left px-5 py-3">Mode</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Last seen</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {agents.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                  No agents installed yet. Give a customer an invite URL and ask them to download the agent.
                </td>
              </tr>
            )}
            {agents.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3 font-medium">{a.hostname}</td>
                <td className="px-5 py-3">{a.customer.name}</td>
                <td className="px-5 py-3 text-slate-500">
                  {a.osName} {a.osVersion}
                </td>
                <td className="px-5 py-3 text-slate-500">
                  {a.unattended ? 'Unattended' : 'Attended'}
                </td>
                <td className="px-5 py-3">
                  <span className={`badge ${
                    a.status === 'ONLINE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'
                  }`}>
                    {a.status}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-500 text-xs">
                  {a.lastHeartbeat ? new Date(a.lastHeartbeat).toLocaleString() : '—'}
                </td>
                <td className="px-5 py-3 text-right">
                  <Link
                    href={`/admin/remote/new?agent=${a.id}`}
                    className="text-brand-600 hover:underline disabled:opacity-40 aria-disabled:opacity-40"
                    aria-disabled={a.status !== 'ONLINE'}
                  >
                    {a.status === 'ONLINE' ? 'Connect →' : 'Offline'}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
