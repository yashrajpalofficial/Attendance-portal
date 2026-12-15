import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const anyUser = await db.user.count();
  if (anyUser === 0) redirect('/setup');
  const u = await currentUser();
  if (u) redirect(u.role === 'CUSTOMER' ? '/portal' : '/admin');

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-2xl font-semibold mb-1">Sign in</h1>
        <p className="text-sm text-slate-500 mb-6">Access your CloudWorks support console.</p>
        <LoginForm />
        <p className="text-xs text-slate-500 mt-6">
          Have a customer invite?{' '}
          <Link href="/invite" className="text-brand-600 hover:underline">Redeem it here</Link>.
        </p>
      </div>
    </main>
  );
}
