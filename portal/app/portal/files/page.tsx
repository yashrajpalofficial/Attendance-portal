import { requireCustomer } from '@/lib/auth';
import { FileBrowser } from '@/components/FileBrowser';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function CustomerFiles() {
  const me = await requireCustomer();
  const customer = me.customerId
    ? await db.customer.findUnique({ where: { id: me.customerId } })
    : null;

  const used = Number(customer?.storageBytes ?? 0);
  const quota = Number(customer?.storageQuota ?? 0);
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;

  return (
    <div>
      <div className="px-6 pt-6">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Files</h1>
            <p className="text-sm text-slate-500">Securely store and share files with your support team.</p>
          </div>
          <div className="text-xs text-slate-500">
            {(used / 1024 / 1024).toFixed(1)} MB of {(quota / 1024 / 1024 / 1024).toFixed(1)} GB used
          </div>
        </div>
        <div className="mt-2 h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full bg-brand-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <FileBrowser />
    </div>
  );
}
