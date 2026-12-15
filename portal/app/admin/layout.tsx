import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { Sidebar, type NavItem } from '@/components/Sidebar';
import { Icons } from '@/components/icons';
import { db } from '@/lib/db';

const NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: Icons.Dashboard },
  { href: '/admin/customers', label: 'Customers', icon: Icons.Users },
  { href: '/admin/tickets', label: 'Tickets', icon: Icons.Tickets, badgeKey: 'openTickets' },
  { href: '/admin/chat', label: 'Chat', icon: Icons.Chat, badgeKey: 'unreadChat' },
  { href: '/admin/files', label: 'Files', icon: Icons.Files },
  { href: '/admin/remote', label: 'Remote sessions', icon: Icons.Monitor },
  { href: '/admin/notifications', label: 'Notifications', icon: Icons.Bell },
  { href: '/admin/agents', label: 'Agent downloads', icon: Icons.Download },
  { href: '/admin/settings', label: 'Settings', icon: Icons.Settings },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role === 'CUSTOMER') redirect('/portal');

  const [openTickets, unreadChat] = await Promise.all([
    db.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    0, // placeholder — chat unread count wires up once chat is fully live
  ]);

  return (
    <div className="flex min-h-screen">
      <Sidebar
        items={NAV}
        title="CloudWorks Admin"
        subtitle={user.displayName}
        badges={{ openTickets, unreadChat }}
      />
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between">
          <div className="text-sm text-slate-500">
            Signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{user.email}</span>
          </div>
          <div className="text-xs text-slate-500">Role: {user.role}</div>
        </header>
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
