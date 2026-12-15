import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { AcceptForm } from './AcceptForm';

export const dynamic = 'force-dynamic';

export default async function InviteTokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const { token } = await params;
  const { k } = await searchParams;

  const invite = await db.inviteToken.findUnique({
    where: { token },
    include: { customer: true },
  });
  if (!invite) notFound();

  const expired = invite.expiresAt < new Date();
  const consumed = invite.uses >= invite.maxUses;

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="card w-full max-w-md p-8">
        <div className="text-xs text-slate-500">Invitation from CloudWorks</div>
        <h1 className="text-2xl font-semibold mt-1">Welcome, {invite.customer.name}</h1>
        {expired && (
          <div className="mt-4 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-3">
            This invite has expired. Ask your support contact for a new link.
          </div>
        )}
        {!expired && consumed && (
          <div className="mt-4 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-3">
            This invite has already been redeemed.
          </div>
        )}
        {!expired && !consumed && (
          <>
            <p className="text-sm text-slate-500 mt-2">
              Finish setting up your account by choosing a password. You'll use your email
              and this password to sign in from now on.
            </p>
            <div className="mt-6">
              <AcceptForm token={token} prefilledKey={k ?? ''} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}
