import Link from 'next/link';
import { db } from '@/lib/db';
import { NewCustomerButton } from './NewCustomerButton';

export const dynamic = 'force-dynamic';

const STATUS_CLS: Record<string, string> = {
  INVITED: 'bg-amber-100 text-amber-700',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  PERMANENT: 'bg-brand-100 text-brand-700',
  SUSPENDED: 'bg-slate-100 text-slate-700',
  ARCHIVED: 'bg-slate-100 text-slate-500',
};

export default async function CustomersPage() {
  const customers = await db.customer.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { users: true, tickets: true, agents: true } },
    },
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Customers</h1>
          <p className="text-sm text-slate-500">
            Invite, manage, and track all your customers in one place.
          </p>
        </div>
        <NewCustomerButton />
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 text-xs uppercase tracking-wider">
            <tr>
              <th className="text-left px-5 py-3">Customer</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Users</th>
              <th className="text-left px-5 py-3">Agents</th>
              <th className="text-left px-5 py-3">Tickets</th>
              <th className="text-left px-5 py-3">Added</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {customers.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                  No customers yet. Add your first one above.
                </td>
              </tr>
            )}
            {customers.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3">
                  <div className="font-medium">{c.name}</div>
                  {c.companyName && (
                    <div className="text-xs text-slate-500">{c.companyName}</div>
                  )}
                </td>
                <td className="px-5 py-3">
                  <span className={`badge ${STATUS_CLS[c.status]}`}>{c.status}</span>
                </td>
                <td className="px-5 py-3">{c._count.users}</td>
                <td className="px-5 py-3">{c._count.agents}</td>
                <td className="px-5 py-3">{c._count.tickets}</td>
                <td className="px-5 py-3 text-slate-500">
                  {new Date(c.createdAt).toLocaleDateString()}
                </td>
                <td className="px-5 py-3 text-right">
                  <Link href={`/admin/customers/${c.id}`} className="text-brand-600 hover:underline">
                    Open →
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
