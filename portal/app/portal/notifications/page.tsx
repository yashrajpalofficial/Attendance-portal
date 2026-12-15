import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { NotificationList } from '@/components/NotificationList';
import { EnablePushButton } from '@/components/EnablePushButton';

export const dynamic = 'force-dynamic';

export default async function CustomerNotifs() {
  const me = await requireUser();
  const items = await db.notification.findMany({
    where: { userId: me.id },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-slate-500">
            Everything we've sent you — read in the panel or delivered to your desktop.
          </p>
        </div>
        <EnablePushButton />
      </div>
      <NotificationList items={items.map((n) => ({
        id: n.id, title: n.title, body: n.body, severity: n.severity,
        linkUrl: n.linkUrl, style: n.style as object | null,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      }))} />
    </div>
  );
}
