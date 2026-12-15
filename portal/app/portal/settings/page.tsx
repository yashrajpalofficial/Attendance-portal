import { requireCustomer } from '@/lib/auth';
import { EnablePushButton } from '@/components/EnablePushButton';

export default async function CustomerSettings() {
  const me = await requireCustomer();
  return (
    <div className="p-6 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-slate-500">Your account and notification preferences.</p>
      </div>

      <div className="card p-5 space-y-2">
        <div className="text-sm"><span className="text-slate-500">Name:</span> {me.displayName}</div>
        <div className="text-sm"><span className="text-slate-500">Email:</span> {me.email}</div>
      </div>

      <div className="card p-5 space-y-3">
        <div className="text-sm font-semibold">Notifications</div>
        <div className="text-xs text-slate-500">
          Allow your browser to show alerts when a new ticket update or notification arrives.
        </div>
        <EnablePushButton />
      </div>
    </div>
  );
}
