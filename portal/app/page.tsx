import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  // First-run: if there is no admin yet, send the visitor straight to /setup.
  const anyUser = await db.user.count();
  if (anyUser === 0) redirect('/setup');

  const user = await currentUser();
  if (user) {
    if (user.role === 'CUSTOMER') redirect('/portal');
    redirect('/admin');
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-xl w-full card p-10 text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-600 text-white mb-6">
          <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7l9-4 9 4-9 4-9-4z" />
            <path d="M3 12l9 4 9-4" />
            <path d="M3 17l9 4 9-4" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">CloudWorks Support Portal</h1>
        <p className="text-slate-600 dark:text-slate-400 mt-3">
          A centrally managed support platform for your customers — remote desktop, chat,
          tickets, file storage, and notifications in one place.
        </p>
        <div className="flex gap-3 justify-center mt-8">
          <Link href="/login" className="btn-primary">Admin sign in</Link>
          <Link href="/invite" className="btn-secondary">I have an invite</Link>
        </div>
      </div>
    </main>
  );
}
