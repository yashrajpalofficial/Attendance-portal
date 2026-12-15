import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { Sidebar, type NavItem } from '@/components/Sidebar';
import { Icons } from '@/components/icons';

const NAV: NavItem[] = [
  { href: '/portal', label: 'Home', icon: Icons.Dashboard },
  { href: '/portal/tickets', label: 'Support tickets', icon: Icons.Tickets, badgeKey: 'openTickets' },
  { href: '/portal/chat', label: 'Chat', icon: Icons.Chat, badgeKey: 'unreadChat' },
  { href: '/portal/files', label: 'Files', icon: Icons.Files },
  { href: '/portal/notifications', label: 'Notifications', icon: Icons.Bell, badgeKey: 'unreadNotifs' },
  { href: '/portal/download', label: 'Download agent', icon: Icons.Download },
  { href: '/portal/settings', label: 'Settings', icon: Icons.Settings },
];

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role !== 'CUSTOMER') redirect('/admin');

  const [openTickets, unreadNotifs] = await Promise.all([
    db.supportTicket.count({
      where: { requesterId: user.id, status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'] } },
    }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  const customer = user.customerId
    ? await db.customer.findUnique({ where: { id: user.customerId } })
    : null;

  return (
    <div className="flex min-h-screen">
      <Sidebar
        items={NAV}
        title={customer?.name ?? 'My workspace'}
        subtitle={user.displayName}
        badges={{ openTickets, unreadNotifs, unreadChat: 0 }}
      />
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between">
          <div className="text-sm text-slate-500">
            Signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{user.email}</span>
          </div>
          <a href="/portal/tickets/new" className="btn-primary h-9 px-3 text-xs">New ticket</a>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
