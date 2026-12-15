// Plain-CommonJS WebSocket handlers invoked by server.js on upgrade.
// Keeps this file requireable without a build step (no TS, no "@/..." alias).
//
// Browser clients connect to  /api/ws        (auth: cw_session cookie)
// Native agents connect to    /api/agent/ws  (auth: ?id=&k= query params)
//
// Both use the `ws` library's WebSocket. `conn.socket.send(data)` works for both.
'use strict';

const crypto = require('crypto');
const jose = require('jose');
const { PrismaClient } = require('@prisma/client');

// Reuse a single PrismaClient across the server. In dev, Next.js hot-reloads
// the TS module graph but this .js file is cached by Node's require cache so
// we only ever hold one.
const db = globalThis.__cw_prisma || (globalThis.__cw_prisma = new PrismaClient());

const SESSION_COOKIE = 'cw_session';

function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET must be a 32+ char string');
  return new TextEncoder().encode(s);
}

function sha256Hex(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function currentUserFromReq(req) {
  const raw = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!raw) return null;
  const idx = raw.lastIndexOf('.');
  if (idx < 0) return null;
  const jwtPart = raw.slice(0, idx);
  const token = raw.slice(idx + 1);
  let payload;
  try {
    const { payload: p } = await jose.jwtVerify(jwtPart, jwtSecret());
    payload = p;
  } catch {
    return null;
  }
  const session = await db.session.findUnique({
    where: { id: payload.sid },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.tokenHash !== sha256Hex(token)) return null;
  if (session.user.disabled) return null;
  db.user.update({ where: { id: session.userId }, data: { lastSeenAt: new Date() } }).catch(() => {});
  return session.user;
}

// ---- in-memory connection registry ----

const conns = new Map();
const byUser = new Map();
const byChannel = new Map();

function register(connId, conn) {
  conns.set(connId, conn);
  let s = byUser.get(conn.userId);
  if (!s) { s = new Set(); byUser.set(conn.userId, s); }
  s.add(connId);
}

function unregister(connId) {
  const c = conns.get(connId);
  if (!c) return;
  conns.delete(connId);
  byUser.get(c.userId)?.delete(connId);
  for (const ch of c.subscriptions) byChannel.get(ch)?.delete(connId);
}

function subscribe(connId, channel) {
  const c = conns.get(connId);
  if (!c) return;
  c.subscriptions.add(channel);
  let s = byChannel.get(channel);
  if (!s) { s = new Set(); byChannel.set(channel, s); }
  s.add(connId);
}

function unsubscribe(connId, channel) {
  const c = conns.get(connId);
  if (!c) return;
  c.subscriptions.delete(channel);
  byChannel.get(channel)?.delete(connId);
}

function broadcastToChannel(channel, payload, exceptConnId) {
  const data = JSON.stringify(payload);
  const set = byChannel.get(channel);
  if (!set) return 0;
  let n = 0;
  for (const id of set) {
    if (id === exceptConnId) continue;
    const c = conns.get(id);
    if (!c) continue;
    try { c.socket.send(data); n++; } catch { /* dead socket */ }
  }
  return n;
}

function sendToUser(userId, payload) {
  const data = JSON.stringify(payload);
  const set = byUser.get(userId);
  if (!set) return 0;
  let n = 0;
  for (const id of set) {
    const c = conns.get(id);
    if (!c) continue;
    try { c.socket.send(data); n++; } catch {}
  }
  return n;
}

function randomId(bytes) {
  return crypto.randomBytes(bytes).toString('hex').slice(0, bytes);
}

// ---- portal (browser) handler ----

async function handlePortalWs(ws, req) {
  const user = await currentUserFromReq(req);
  if (!user) { ws.close(1008, 'unauthorized'); return; }

  const connId = randomId(16);
  register(connId, {
    userId: user.id,
    customerId: user.customerId,
    role: user.role,
    socket: ws,
    subscriptions: new Set(),
  });

  ws.send(JSON.stringify({ type: 'ready', connId, userId: user.id }));

  ws.on('message', async (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString('utf8')); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'chat.subscribe': {
        const roomId = String(msg.roomId || '');
        if (!roomId) return;
        const member = await db.chatMember.findUnique({
          where: { roomId_userId: { roomId, userId: user.id } },
        });
        if (!member) {
          ws.send(JSON.stringify({ type: 'error', error: 'not a member' }));
          return;
        }
        subscribe(connId, `chat:${roomId}`);
        ws.send(JSON.stringify({ type: 'chat.subscribed', roomId }));
        break;
      }
      case 'chat.unsubscribe': {
        unsubscribe(connId, `chat:${String(msg.roomId || '')}`);
        break;
      }
      case 'chat.send': {
        const roomId = String(msg.roomId || '');
        const body = String(msg.body || '').slice(0, 10000);
        if (!roomId || !body.trim()) return;
        const member = await db.chatMember.findUnique({
          where: { roomId_userId: { roomId, userId: user.id } },
        });
        if (!member) return;
        const row = await db.chatMessage.create({ data: { roomId, senderId: user.id, body } });
        await db.chatRoom.update({ where: { id: roomId }, data: { lastMessageAt: new Date() } });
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
        const roomId = String(msg.roomId || '');
        if (!roomId) return;
        broadcastToChannel(`chat:${roomId}`,
          { type: 'chat.typing', roomId, userId: user.id }, connId);
        break;
      }
      case 'rtc.subscribe': {
        const sid = String(msg.sessionId || '');
        if (!sid) return;
        const rs = await db.remoteSession.findUnique({ where: { id: sid } });
        if (!rs) return;
        if (user.role !== 'ADMIN' && rs.operatorId !== user.id) {
          ws.send(JSON.stringify({ type: 'error', error: 'rtc: forbidden' }));
          return;
        }
        subscribe(connId, `rtc:${sid}`);
        break;
      }
      case 'rtc.signal': {
        const sid = String(msg.sessionId || '');
        if (!sid) return;
        const rs = await db.remoteSession.findUnique({ where: { id: sid } });
        if (!rs) return;
        if (user.role !== 'ADMIN' && rs.operatorId !== user.id) return;
        broadcastToChannel(`rtc:${sid}`,
          { type: 'rtc.signal', sessionId: sid, from: user.id, data: msg.data }, connId);
        broadcastToChannel(`agent:${rs.agentId}`,
          { type: 'rtc.signal', sessionId: sid, from: user.id, data: msg.data });
        break;
      }
      case 'ping': {
        ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        break;
      }
    }
  });

  ws.on('close', () => unregister(connId));
  ws.on('error', () => unregister(connId));
}

// ---- agent (native desktop app) handler ----

async function handleAgentWs(ws, req, url) {
  const id = url.searchParams.get('id');
  const key = url.searchParams.get('k');
  if (!id || !key) { ws.close(1008, 'missing creds'); return; }

  const agent = await db.desktopAgent.findUnique({
    where: { id },
    include: { customer: true },
  });
  if (!agent || agent.agentKeyHash !== sha256Hex(key)) {
    ws.close(1008, 'unauthorized');
    return;
  }

  const connId = `agent:${id}`;
  // If the agent reconnects, drop the old socket entry first.
  unregister(connId);
  register(connId, {
    userId: `agent:${id}`,
    customerId: agent.customerId,
    role: 'AGENT_DEVICE',
    socket: ws,
    subscriptions: new Set(),
  });
  subscribe(connId, `agent:${id}`);

  await db.desktopAgent.update({
    where: { id },
    data: { status: 'ONLINE', lastHeartbeat: new Date() },
  }).catch(() => {});

  ws.on('message', async (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString('utf8')); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'hello': {
        await db.desktopAgent.update({
          where: { id },
          data: {
            hostname: String(msg.hostname || agent.hostname || ''),
            osName: String(msg.osName || ''),
            osVersion: String(msg.osVersion || ''),
            arch: String(msg.arch || ''),
            agentVersion: String(msg.version || ''),
            publicIp: String(msg.publicIp || ''),
            localIp: String(msg.localIp || ''),
            status: 'ONLINE',
            lastHeartbeat: new Date(),
          },
        }).catch(() => {});
        break;
      }
      case 'heartbeat': {
        await db.desktopAgent.update({
          where: { id },
          data: { lastHeartbeat: new Date(), status: 'ONLINE' },
        }).catch(() => {});
        break;
      }
      case 'rtc.signal': {
        const sid = String(msg.sessionId || '');
        if (!sid) break;
        broadcastToChannel(`rtc:${sid}`,
          { type: 'rtc.signal', sessionId: sid, from: 'agent', data: msg.data });
        break;
      }
      case 'rtc.ready': {
        const sid = String(msg.sessionId || '');
        if (!sid) break;
        await db.remoteSession.update({
          where: { id: sid }, data: { status: 'ACTIVE', startedAt: new Date() },
        }).catch(() => {});
        broadcastToChannel(`rtc:${sid}`, { type: 'rtc.ready', sessionId: sid });
        break;
      }
      case 'rtc.rejected': {
        const sid = String(msg.sessionId || '');
        if (!sid) break;
        await db.remoteSession.update({
          where: { id: sid }, data: { status: 'REJECTED', endedAt: new Date() },
        }).catch(() => {});
        broadcastToChannel(`rtc:${sid}`, { type: 'rtc.rejected', sessionId: sid });
        break;
      }
    }
  });

  ws.on('close', async () => {
    unregister(connId);
    await db.desktopAgent.update({
      where: { id }, data: { status: 'OFFLINE' },
    }).catch(() => {});
  });

  ws.on('error', () => unregister(connId));
}

module.exports = {
  handlePortalWs,
  handleAgentWs,
  // Exposed so Next.js route handlers (REST) can push to live sockets.
  // Required via `require('../../lib/ws-handlers.js')` from those handlers.
  broadcastToChannel,
  sendToUser,
};
