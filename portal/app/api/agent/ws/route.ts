// Native desktop agents connect here. Authentication is by the agent key
// baked into the installer, sent as:
//   wss://portal/api/agent/ws?id=<agentId>&k=<agentKey>
//
// Message types the agent sends:
//   hello        { version, hostname, osName, osVersion, arch, publicIp, localIp }
//   heartbeat    {}
//   rtc.signal   { sessionId, data }  — relayed to the operator
//   rtc.ready    { sessionId }        — agent has accepted and is ready
//
// Messages the agent receives:
//   notification { title, body, severity, style, silent }
//   rtc.request  { sessionId, operatorId, kind }
//   rtc.signal   { sessionId, data }
//   rtc.end      { sessionId }
//   update       { version, downloadUrl, silent }   — silent self-update
//   config       { ... }

import { upgradeWebSocket } from '@vercel/functions';
import { db } from '@/lib/db';
import { sha256 } from '@/lib/ids';
import { broadcastToChannel, register, unregister, subscribe } from '@/lib/ws-registry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const key = url.searchParams.get('k');
  if (!id || !key) return new Response('Missing credentials', { status: 401 });

  const agent = await db.desktopAgent.findUnique({
    where: { id },
    include: { customer: true },
  });
  if (!agent || agent.agentKeyHash !== sha256(key)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const { socket, response } = upgradeWebSocket(req);

  const connId = `agent:${id}`;
  register(connId, {
    userId: `agent:${id}`,
    customerId: agent.customerId,
    role: 'AGENT_DEVICE',
    socket,
    subscriptions: new Set(),
  });
  subscribe(connId, `agent:${id}`);

  await db.desktopAgent.update({
    where: { id },
    data: { status: 'ONLINE', lastHeartbeat: new Date() },
  });

  socket.addEventListener('message', async (event: MessageEvent) => {
    let msg: { type: string; [k: string]: unknown };
    try { msg = JSON.parse(String(event.data)); } catch { return; }

    switch (msg.type) {
      case 'hello': {
        await db.desktopAgent.update({
          where: { id },
          data: {
            hostname: String(msg.hostname ?? agent.hostname),
            osName: String(msg.osName ?? ''),
            osVersion: String(msg.osVersion ?? ''),
            arch: String(msg.arch ?? ''),
            agentVersion: String(msg.version ?? ''),
            publicIp: String(msg.publicIp ?? ''),
            localIp: String(msg.localIp ?? ''),
            status: 'ONLINE',
            lastHeartbeat: new Date(),
          },
        });
        break;
      }
      case 'heartbeat': {
        await db.desktopAgent.update({
          where: { id }, data: { lastHeartbeat: new Date(), status: 'ONLINE' },
        });
        break;
      }
      case 'rtc.signal': {
        const sid = String(msg.sessionId ?? '');
        if (!sid) break;
        broadcastToChannel(`rtc:${sid}`, { type: 'rtc.signal', sessionId: sid, from: 'agent', data: msg.data });
        break;
      }
      case 'rtc.ready': {
        const sid = String(msg.sessionId ?? '');
        if (!sid) break;
        await db.remoteSession.update({
          where: { id: sid }, data: { status: 'ACTIVE', startedAt: new Date() },
        }).catch(() => {});
        broadcastToChannel(`rtc:${sid}`, { type: 'rtc.ready', sessionId: sid });
        break;
      }
      case 'rtc.rejected': {
        const sid = String(msg.sessionId ?? '');
        await db.remoteSession.update({
          where: { id: sid }, data: { status: 'REJECTED', endedAt: new Date() },
        }).catch(() => {});
        broadcastToChannel(`rtc:${sid}`, { type: 'rtc.rejected', sessionId: sid });
        break;
      }
    }
  });

  socket.addEventListener('close', async () => {
    unregister(connId);
    await db.desktopAgent.update({
      where: { id }, data: { status: 'OFFLINE' },
    }).catch(() => {});
  });

  return response;
}
