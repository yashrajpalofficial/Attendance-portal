import Link from 'next/link';
import { requireCustomer } from '@/lib/auth';
import { db } from '@/lib/db';
import { STATUS_CLS, STATUS_LABEL, PRIORITY_CLS } from '@/lib/tickets';

export const dynamic = 'force-dynamic';

export default async function CustomerTicketList() {
  const me = await requireCustomer();
  const tickets = await db.supportTicket.findMany({
    where: { requesterId: me.id },
    orderBy: { updatedAt: 'desc' },
    include: { _count: { select: { messages: true } } },
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Support tickets</h1>
          <p className="text-sm text-slate-500">All your requests, old and new.</p>
        </div>
        <Link href="/portal/tickets/new" className="btn-primary">New ticket</Link>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-5 py-3">#</th>
              <th className="text-left px-5 py-3">Subject</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Priority</th>
              <th className="text-left px-5 py-3">Replies</th>
              <th className="text-left px-5 py-3">Last update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {tickets.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                  You have no tickets yet.
                </td>
              </tr>
            )}
            {tickets.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3 font-mono text-xs text-slate-500">#{t.number}</td>
                <td className="px-5 py-3">
                  <Link href={`/portal/tickets/${t.id}`} className="font-medium hover:text-brand-600">
                    {t.subject}
                  </Link>
                </td>
                <td className="px-5 py-3">
                  <span className={`badge ${STATUS_CLS[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                </td>
                <td className="px-5 py-3">
                  <span className={`badge ${PRIORITY_CLS[t.priority]}`}>{t.priority}</span>
                </td>
                <td className="px-5 py-3 text-slate-500">{t._count.messages}</td>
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
