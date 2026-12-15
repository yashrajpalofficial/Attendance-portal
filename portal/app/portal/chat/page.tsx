import { requireCustomer } from '@/lib/auth';
import { ChatApp } from '@/components/ChatApp';

export default async function CustomerChat() {
  const me = await requireCustomer();
  return (
    <div className="h-[calc(100vh-4rem)]">
      <ChatApp me={{ id: me.id, displayName: me.displayName, role: me.role }} />
    </div>
  );
}
