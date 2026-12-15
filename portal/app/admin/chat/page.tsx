import { requireAdmin } from '@/lib/auth';
import { ChatApp } from '@/components/ChatApp';

export default async function AdminChat() {
  const me = await requireAdmin();
  return (
    <div className="h-[calc(100vh-4rem)]">
      <ChatApp me={{ id: me.id, displayName: me.displayName, role: me.role }} />
    </div>
  );
}
