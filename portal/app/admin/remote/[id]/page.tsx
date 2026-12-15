import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { RemoteViewer } from './RemoteViewer';

export const dynamic = 'force-dynamic';

export default async function RemoteSessionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const session = await db.remoteSession.findUnique({
    where: { id },
    include: { agent: true, customer: true },
  });
  if (!session) notFound();

  const iceServers = buildIceServers();
  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col">
      <div className="h-14 shrink-0 px-5 bg-slate-900 text-white flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold">
            {session.customer.name} · {session.agent.hostname}
          </div>
          <div className="text-xs text-slate-400">
            Session {session.id.slice(0, 8)} · {session.kind}
          </div>
        </div>
        <form action={`/api/remote/sessions/${session.id}/end`} method="post">
          <button className="btn-danger h-9 px-3 text-xs" type="submit">End session</button>
        </form>
      </div>
      <RemoteViewer
        sessionId={session.id}
        canControl={session.kind === 'CONTROL'}
        iceServers={iceServers}
      />
    </div>
  );
}

function buildIceServers() {
  const list: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turnUrl = process.env.TURN_SERVER_URL;
  if (turnUrl) {
    list.push({
      urls: turnUrl,
      username: process.env.TURN_SERVER_USERNAME,
      credential: process.env.TURN_SERVER_CREDENTIAL,
    });
  }
  return list;
}
