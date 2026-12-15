import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminAgents() {
  await requireAdmin();
  const owner = process.env.AGENT_RELEASES_OWNER;
  const repo = process.env.AGENT_RELEASES_REPO;
  const tag = process.env.AGENT_RELEASES_LATEST_TAG;
  const configured = !!(owner && repo && tag);

  const agents = await db.desktopAgent.findMany({
    include: { customer: true },
    orderBy: { lastHeartbeat: 'desc' },
    take: 200,
  });

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold">Agent downloads</h1>
        <p className="text-sm text-slate-500">
          Where customers can grab the native agent, and which installers you've published.
        </p>
      </div>

      <div className="card p-5 text-sm space-y-2">
        <div className="font-semibold">Current release</div>
        {configured ? (
          <ul className="text-slate-600 space-y-1">
            <li>Owner: <span className="font-mono">{owner}</span></li>
            <li>Repository: <span className="font-mono">{repo}</span></li>
            <li>Tag served to customers: <span className="font-mono">{tag}</span></li>
          </ul>
        ) : (
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
            No release configured. Tag <span className="font-mono">agent-vX.Y.Z</span> to run the
            CI build and set <span className="font-mono">AGENT_RELEASES_OWNER</span>,{' '}
            <span className="font-mono">AGENT_RELEASES_REPO</span>, and{' '}
            <span className="font-mono">AGENT_RELEASES_LATEST_TAG</span> in your Vercel env.
          </div>
        )}
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Installed agents
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-5 py-3">Host</th>
              <th className="text-left px-5 py-3">Customer</th>
              <th className="text-left px-5 py-3">OS</th>
              <th className="text-left px-5 py-3">Version</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Installed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {agents.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                  No agents enrolled yet.
                </td>
              </tr>
            )}
            {agents.map((a) => (
              <tr key={a.id}>
                <td className="px-5 py-3 font-medium">{a.hostname}</td>
                <td className="px-5 py-3">{a.customer.name}</td>
                <td className="px-5 py-3 text-slate-500">{a.osName}</td>
                <td className="px-5 py-3 text-slate-500 font-mono text-xs">{a.agentVersion ?? '—'}</td>
                <td className="px-5 py-3">
                  <span className={`badge ${a.status === 'ONLINE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                    {a.status}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-500 text-xs">
                  {new Date(a.installedAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
