import Link from 'next/link';
import { db } from '@/lib/db';
import { STATUS_CLS, STATUS_LABEL, PRIORITY_CLS } from '@/lib/tickets';

export const dynamic = 'force-dynamic';

export default async function AdminTickets({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const where = status
    ? { status: status as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'WAITING_CUSTOMER' }
    : { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'] as const } };

  const tickets = await db.supportTicket.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    include: { customer: true, requester: true, assignee: true },
    take: 200,
  });

  const filters = [
    { label: 'Active', href: '/admin/tickets' },
    { label: 'Open', href: '/admin/tickets?status=OPEN' },
    { label: 'In progress', href: '/admin/tickets?status=IN_PROGRESS' },
    { label: 'Waiting on customer', href: '/admin/tickets?status=WAITING_CUSTOMER' },
    { label: 'Resolved', href: '/admin/tickets?status=RESOLVED' },
    { label: 'Closed', href: '/admin/tickets?status=CLOSED' },
  ];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Support tickets</h1>
        <p className="text-sm text-slate-500">Triage and respond to customer requests.</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {filters.map((f) => (
          <Link
            key={f.href}
            href={f.href}
            className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-5 py-3">#</th>
              <th className="text-left px-5 py-3">Subject</th>
              <th className="text-left px-5 py-3">Customer</th>
              <th className="text-left px-5 py-3">Requester</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Priority</th>
              <th className="text-left px-5 py-3">Assigned</th>
              <th className="text-left px-5 py-3">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {tickets.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                  No tickets match these filters.
                </td>
              </tr>
            )}
            {tickets.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3 font-mono text-xs text-slate-500">#{t.number}</td>
                <td className="px-5 py-3">
                  <Link href={`/admin/tickets/${t.id}`} className="font-medium hover:text-brand-600">
                    {t.subject}
                  </Link>
                </td>
                <td className="px-5 py-3">{t.customer.name}</td>
                <td className="px-5 py-3 text-slate-500">{t.requester.displayName}</td>
                <td className="px-5 py-3">
                  <span className={`badge ${STATUS_CLS[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                </td>
                <td className="px-5 py-3">
                  <span className={`badge ${PRIORITY_CLS[t.priority]}`}>{t.priority}</span>
                </td>
                <td className="px-5 py-3 text-slate-500">
                  {t.assignee?.displayName ?? '—'}
                </td>
                <td className="px-5 py-3 text-slate-500 text-xs">
                  {new Date(t.updatedAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
