import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { mailConfigured } from '@/lib/mail';
import { MailSettingsForm } from './MailSettingsForm';

export const dynamic = 'force-dynamic';

export default async function AdminSettings() {
  const admin = await requireAdmin();
  const staff = await db.user.findMany({
    where: { role: { in: ['ADMIN', 'AGENT'] } },
    orderBy: { createdAt: 'asc' },
  });
  const mailOn = await mailConfigured();

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-slate-500">Configuration and staff access.</p>
      </div>

      <div className="card p-5 space-y-3">
        <div className="text-sm font-semibold">Your account</div>
        <div className="text-sm">
          <span className="text-slate-500">Name:</span> {admin.displayName}
        </div>
        <div className="text-sm">
          <span className="text-slate-500">Email:</span> {admin.email}
        </div>
        <div className="text-sm">
          <span className="text-slate-500">Role:</span> {admin.role}
        </div>
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Staff members
        </div>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {staff.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3 font-medium">{u.displayName}</td>
                <td className="px-5 py-3 text-slate-500">{u.email}</td>
                <td className="px-5 py-3 text-slate-500">{u.role}</td>
                <td className="px-5 py-3 text-slate-500 text-xs">
                  {u.lastSeenAt ? `Seen ${new Date(u.lastSeenAt).toLocaleString()}` : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MailSettingsForm
        initialGithubLogin={admin.githubLogin ?? ''}
        initialMailPref={admin.mailPref as 'NONE' | 'MENTIONS' | 'ALL'}
        mailConfigured={mailOn}
      />

      <div className="card p-5 text-sm space-y-2">
        <div className="font-semibold">Environment</div>
        <ul className="text-slate-600 space-y-1 text-xs font-mono">
          <li>NEXT_PUBLIC_PORTAL_URL: {process.env.NEXT_PUBLIC_PORTAL_URL ?? '(unset)'}</li>
          <li>VAPID public key: {process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ? '✓ set' : '✗ unset'}</li>
          <li>TURN server: {process.env.TURN_SERVER_URL ? '✓ set' : '✗ unset (STUN only)'}</li>
          <li>Agent releases: {process.env.AGENT_RELEASES_OWNER ? '✓ set' : '✗ unset'}</li>
          <li>GitHub mail transport: {mailOn ? '✓ configured' : '✗ set GITHUB_MAIL_REPO + GITHUB_MAIL_TOKEN'}</li>
        </ul>
        <div className="text-[11px] text-slate-500 pt-2">
          Secret env values (tokens, keys, DB URLs) are never shown here — only whether they are set.
        </div>
      </div>
    </div>
  );
}
