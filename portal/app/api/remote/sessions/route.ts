import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { broadcastToChannel, subscribe } from '@/lib/ws-registry';
import { audit } from '@/lib/audit';

const Body = z.object({
  agentId: z.string(),
  kind: z.enum(['VIEW', 'CONTROL', 'FILE']).default('VIEW'),
});

export async function POST(req: Request) {
  const admin = await requireAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });

  const agent = await db.desktopAgent.findUnique({ where: { id: parsed.data.agentId } });
  if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  if (agent.status !== 'ONLINE') {
    return NextResponse.json({ error: 'Agent is offline' }, { status: 409 });
  }

  const session = await db.remoteSession.create({
    data: {
      agentId: agent.id,
      operatorId: admin.id,
      customerId: agent.customerId,
      kind: parsed.data.kind,
      status: agent.unattended ? 'AWAITING_CONSENT' : 'REQUESTED',
    },
  });

  // Tell the agent to start the session (it will show a consent prompt unless unattended).
  // Pass down the ICE server list from the portal's env so the agent doesn't need
  // to know TURN credentials.
  const iceServers: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  if (process.env.TURN_SERVER_URL) {
    iceServers.push({
      urls: process.env.TURN_SERVER_URL,
      username: process.env.TURN_SERVER_USERNAME,
      credential: process.env.TURN_SERVER_CREDENTIAL,
    });
  }
  broadcastToChannel(`agent:${agent.id}`, {
    type: 'rtc.request',
    sessionId: session.id,
    operatorId: admin.id,
    operatorName: admin.displayName,
    kind: parsed.data.kind,
    unattended: agent.unattended,
    iceServers,
  });

  await audit({
    userId: admin.id,
    customerId: agent.customerId,
    action: 'remote.session.requested',
    targetType: 'RemoteSession',
    targetId: session.id,
    payload: { agentId: agent.id, kind: parsed.data.kind },
  });

  return NextResponse.json({ id: session.id });
}
