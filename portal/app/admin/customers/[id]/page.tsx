import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { NewInviteButton } from './NewInviteButton';

export const dynamic = 'force-dynamic';

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customer = await db.customer.findUnique({
    where: { id },
    include: {
      users: true,
      invites: { orderBy: { createdAt: 'desc' }, take: 5 },
      agents: true,
      _count: { select: { tickets: true, files: true } },
    },
  });
  if (!customer) notFound();

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/admin/customers" className="text-sm text-slate-500 hover:text-brand-600">
            ← All customers
          </Link>
          <h1 className="text-2xl font-semibold mt-1">{customer.name}</h1>
          {customer.companyName && (
            <div className="text-sm text-slate-500">{customer.companyName}</div>
          )}
        </div>
        <div className="flex gap-2">
          <NewInviteButton customerId={customer.id} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-5">
          <div className="text-xs text-slate-500 uppercase">Status</div>
          <div className="mt-1 font-semibold">{customer.status}</div>
        </div>
        <div className="card p-5">
          <div className="text-xs text-slate-500 uppercase">Users</div>
          <div className="mt-1 font-semibold">{customer.users.length}</div>
        </div>
        <div className="card p-5">
          <div className="text-xs text-slate-500 uppercase">Agents installed</div>
          <div className="mt-1 font-semibold">{customer.agents.length}</div>
        </div>
      </div>

      <div className="card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Users
        </div>
        {customer.users.length === 0 ? (
          <div className="px-5 py-8 text-sm text-slate-500 text-center">
            No users have accepted an invite yet.
          </div>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customer.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium">{u.displayName}</td>
                  <td className="px-5 py-3 text-slate-500">{u.email}</td>
                  <td className="px-5 py-3 text-slate-500">
                    {u.lastSeenAt ? `Seen ${new Date(u.lastSeenAt).toLocaleString()}` : 'Never signed in'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Recent invites
        </div>
        {customer.invites.length === 0 ? (
          <div className="px-5 py-8 text-sm text-slate-500 text-center">No invites yet.</div>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customer.invites.map((i) => (
                <tr key={i.id}>
                  <td className="px-5 py-3 font-mono text-xs">{i.token.slice(0, 10)}…</td>
                  <td className="px-5 py-3 text-slate-500">
                    Expires {new Date(i.expiresAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 text-slate-500">
                    {i.consumedAt
                      ? `Used ${new Date(i.consumedAt).toLocaleString()}`
                      : `${i.uses}/${i.maxUses} uses`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Installed agents
        </div>
        {customer.agents.length === 0 ? (
          <div className="px-5 py-8 text-sm text-slate-500 text-center">
            No agents installed. Customer can download one from their portal.
          </div>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customer.agents.map((a) => (
                <tr key={a.id}>
                  <td className="px-5 py-3 font-medium">{a.hostname}</td>
                  <td className="px-5 py-3 text-slate-500">{a.osName} {a.osVersion}</td>
                  <td className="px-5 py-3">
                    <span className={`badge ${a.status === 'ONLINE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-500">
                    {a.unattended ? 'Unattended' : 'Attended'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`/admin/remote/new?agent=${a.id}`} className="text-brand-600 hover:underline">
                      Connect →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
