import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { SetupForm } from './SetupForm';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  const n = await db.user.count();
  if (n > 0) redirect('/login');

  return (
    <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="card w-full max-w-lg p-8">
        <div className="mb-6">
          <div className="text-xs font-semibold tracking-wider text-brand-600 uppercase mb-2">
            First-run setup
          </div>
          <h1 className="text-2xl font-semibold mb-1">Create your admin account</h1>
          <p className="text-sm text-slate-500">
            This runs once. After you finish, this page becomes unreachable
            and nobody else can land on it — you only sign in from <code>/login</code>.
          </p>
        </div>
        <SetupForm />
        <p className="mt-6 text-xs text-slate-400 border-t pt-4">
          Trouble? Visit <a href="/api/health" className="underline">/api/health</a> to
          see current state. On a free-tier cloud host the storage may reset
          on restart — if the form reopens later, the host wiped the data.
        </p>
      </div>
    </main>
  );
}
