import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import Link from 'next/link';
import { FileBrowser } from '@/components/FileBrowser';

export const dynamic = 'force-dynamic';

export default async function AdminFiles({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  await requireAdmin();
  const { customer: customerId } = await searchParams;
  const customers = await db.customer.findMany({ orderBy: { name: 'asc' } });

  return (
    <div>
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-semibold">Customer files</h1>
        <p className="text-sm text-slate-500">Pick a customer to browse their storage.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {customers.map((c) => (
            <Link
              key={c.id}
              href={`/admin/files?customer=${c.id}`}
              className={`px-3 py-1.5 rounded-full border text-xs ${
                customerId === c.id
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </div>
      {customerId ? (
        <FileBrowser customerId={customerId} />
      ) : (
        <div className="p-6 text-sm text-slate-500">Pick a customer above.</div>
      )}
    </div>
  );
}
