import { requireCustomer } from '@/lib/auth';

export default async function DownloadAgent() {
  const me = await requireCustomer();
  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Download the desktop agent</h1>
        <p className="text-sm text-slate-500 mt-1">
          Install the agent so your support team can view your screen (with your permission) and
          help resolve issues faster. The agent runs quietly in the system tray.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <DlCard title="Windows" subtitle=".exe installer" href="/api/download/win"
          hint="Downloads a small installer that pre-fills your enrollment token." />
        <DlCard title="macOS" subtitle=".dmg disk image" href="/api/download/mac"
          hint="Universal binary — Apple Silicon and Intel." />
        <DlCard title="Linux" subtitle="AppImage" href="/api/download/linux"
          hint="x86_64 AppImage. No install required — chmod +x and run." />
      </div>

      <div className="card p-5 text-sm space-y-2">
        <div className="font-semibold">What the agent does</div>
        <ul className="list-disc pl-5 text-slate-600 space-y-1">
          <li>Shows you a consent prompt before every remote session (unless you've opted into unattended support).</li>
          <li>Delivers notifications from your support team to your desktop.</li>
          <li>Updates itself silently in the background — no popups.</li>
          <li>You can pause screen sharing or quit the agent any time from the tray icon.</li>
        </ul>
      </div>
      <div className="text-xs text-slate-500">
        Signed in as {me.email}. Your downloads are tied to your account.
      </div>
    </div>
  );
}

function DlCard({ title, subtitle, href, hint }: { title: string; subtitle: string; href: string; hint: string }) {
  return (
    <a href={href} className="card p-5 hover:shadow-md transition">
      <div className="text-lg font-semibold">{title}</div>
      <div className="text-xs text-slate-500">{subtitle}</div>
      <div className="text-xs text-slate-500 mt-3">{hint}</div>
      <div className="text-brand-600 text-sm mt-4">Download →</div>
    </a>
  );
}
