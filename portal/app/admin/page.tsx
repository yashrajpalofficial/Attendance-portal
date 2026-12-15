import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card p-5">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-2 text-3xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export default async function AdminDashboard() {
  const [customers, invited, perm, openTickets, agentsOnline, recentAudit] = await Promise.all([
    db.customer.count(),
    db.customer.count({ where: { status: 'INVITED' } }),
    db.customer.count({ where: { status: 'PERMANENT' } }),
    db.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    db.desktopAgent.count({ where: { status: 'ONLINE' } }),
    db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-slate-500">Everything that happened today, at a glance.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Customers" value={customers} hint={`${perm} permanent`} />
        <Stat label="Pending invites" value={invited} />
        <Stat label="Open tickets" value={openTickets} />
        <Stat label="Agents online" value={agentsOnline} />
      </div>
      <div className="card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="text-sm font-semibold">Recent activity</div>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recentAudit.length === 0 && (
            <div className="px-5 py-8 text-sm text-slate-500 text-center">Nothing here yet.</div>
          )}
          {recentAudit.map((row) => (
            <div key={row.id} className="px-5 py-3 flex items-center gap-4 text-sm">
              <div className="font-mono text-xs text-slate-400 w-40 shrink-0">
                {new Date(row.createdAt).toLocaleString()}
              </div>
              <div className="font-medium">{row.action}</div>
              <div className="text-slate-500 truncate">{row.targetType} {row.targetId}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
