// Portal realtime WebSocket. Handles:
//  - chat messages (type: "chat.send" / "chat.subscribe")
//  - typing/presence
//  - WebRTC signaling for remote desktop (type: "rtc.*")
//  - notifications stream
//
// Agent-side (desktop app) WebSocket is a separate route at /api/agent/ws
// because it authenticates with the agent key, not a user cookie.

import { upgradeWebSocket } from '@vercel/functions';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  broadcastToChannel,
  register,
  sendToUser,
  subscribe as subscribeChan,
  unregister,
  unsubscribe as unsubChan,
} from '@/lib/ws-registry';
import { randomId } from '@/lib/ids';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response('Unauthorized', { status: 401 });

  const { socket, response } = upgradeWebSocket(req);
  const connId = randomId(12);

  register(connId, {
    userId: user.id,
    customerId: user.customerId,
    role: user.role,
    socket,
    subscriptions: new Set(),
  });

  socket.send(JSON.stringify({ type: 'ready', connId, userId: user.id }));

  socket.addEventListener('message', async (event: MessageEvent) => {
    let msg: { type: string; [k: string]: unknown };
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }

    switch (msg.type) {
      case 'chat.subscribe': {
        const roomId = String(msg.roomId ?? '');
        if (!roomId) return;
        // Membership check
        const member = await db.chatMember.findUnique({
          where: { roomId_userId: { roomId, userId: user.id } },
        });
        if (!member) {
          socket.send(JSON.stringify({ type: 'error', error: 'not a member' }));
          return;
        }
        subscribeChan(connId, `chat:${roomId}`);
        socket.send(JSON.stringify({ type: 'chat.subscribed', roomId }));
        break;
      }
      case 'chat.unsubscribe': {
        const roomId = String(msg.roomId ?? '');
        unsubChan(connId, `chat:${roomId}`);
        break;
      }
      case 'chat.send': {
        const roomId = String(msg.roomId ?? '');
        const body = String(msg.body ?? '').slice(0, 10_000);
        if (!roomId || !body.trim()) return;
        const member = await db.chatMember.findUnique({
          where: { roomId_userId: { roomId, userId: user.id } },
        });
        if (!member) return;
        const row = await db.chatMessage.create({
          data: { roomId, senderId: user.id, body },
        });
        await db.chatRoom.update({
          where: { id: roomId },
          data: { lastMessageAt: new Date() },
        });
        broadcastToChannel(`chat:${roomId}`, {
          type: 'chat.message',
          roomId,
          id: row.id,
          senderId: user.id,
          body,
          createdAt: row.createdAt,
        });
        break;
      }
      case 'chat.typing': {
        const roomId = String(msg.roomId ?? '');
        broadcastToChannel(
          `chat:${roomId}`,
          { type: 'chat.typing', roomId, userId: user.id },
          connId,
        );
        break;
      }
      // WebRTC signaling for remote desktop
      case 'rtc.subscribe': {
        const sessionId = String(msg.sessionId ?? '');
        if (!sessionId) return;
        // Only the operator who started the session (or any ADMIN) can
        // subscribe from the browser side. The agent subscribes via its
        // own WebSocket on /api/agent/ws with the agent key.
        const rs = await db.remoteSession.findUnique({ where: { id: sessionId } });
        if (!rs) return;
        const allowed = user.role === 'ADMIN' || rs.operatorId === user.id;
        if (!allowed) {
          socket.send(JSON.stringify({ type: 'error', error: 'rtc: forbidden' }));
          return;
        }
        subscribeChan(connId, `rtc:${sessionId}`);
        break;
      }
      case 'rtc.signal': {
        const sessionId = String(msg.sessionId ?? '');
        if (!sessionId) return;
        const rs = await db.remoteSession.findUnique({ where: { id: sessionId } });
        if (!rs) return;
        const allowed = user.role === 'ADMIN' || rs.operatorId === user.id;
        if (!allowed) return;
        broadcastToChannel(
          `rtc:${sessionId}`,
          { type: 'rtc.signal', sessionId, from: user.id, data: msg.data },
          connId,
        );
        // Also forward to the agent's own channel so it gets the browser's SDP/ICE.
        broadcastToChannel(
          `agent:${rs.agentId}`,
          { type: 'rtc.signal', sessionId, from: user.id, data: msg.data },
        );
        break;
      }
      case 'ping':
        socket.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        break;
    }
  });

  socket.addEventListener('close', () => unregister(connId));
  socket.addEventListener('error', () => unregister(connId));

  return response;
}

// Keep the lint happy: used indirectly via the agent route
export { sendToUser };
