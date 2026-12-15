// In-memory connection registry. One Fluid Compute instance may be reused
// across many concurrent requests (per the Vercel Functions runtime), so we
// keep sockets alive in a module-level map. Cross-instance delivery is
// handled by broadcasting via the DB-backed outbox — reads poll the DB on
// connect, and for live delivery, writes also hit every socket in THIS
// instance. For a single-instance deployment this is enough; multi-instance
// adds fan-out via Vercel Queues (future).

interface Conn {
  userId: string;
  customerId: string | null;
  role: string;
  socket: WebSocket;
  subscriptions: Set<string>; // channel ids (chat room, remote session, agent presence)
}

const conns = new Map<string, Conn>(); // connId -> Conn
const byUser = new Map<string, Set<string>>(); // userId -> connIds
const byChannel = new Map<string, Set<string>>(); // channel -> connIds

export function register(connId: string, conn: Conn) {
  conns.set(connId, conn);
  let set = byUser.get(conn.userId);
  if (!set) {
    set = new Set();
    byUser.set(conn.userId, set);
  }
  set.add(connId);
}

export function unregister(connId: string) {
  const conn = conns.get(connId);
  if (!conn) return;
  conns.delete(connId);
  byUser.get(conn.userId)?.delete(connId);
  for (const ch of conn.subscriptions) byChannel.get(ch)?.delete(connId);
}

export function subscribe(connId: string, channel: string) {
  const conn = conns.get(connId);
  if (!conn) return;
  conn.subscriptions.add(channel);
  let set = byChannel.get(channel);
  if (!set) {
    set = new Set();
    byChannel.set(channel, set);
  }
  set.add(connId);
}

export function unsubscribe(connId: string, channel: string) {
  const conn = conns.get(connId);
  if (!conn) return;
  conn.subscriptions.delete(channel);
  byChannel.get(channel)?.delete(connId);
}

export function broadcastToChannel(channel: string, payload: unknown, exceptConnId?: string) {
  const data = JSON.stringify(payload);
  const set = byChannel.get(channel);
  if (!set) return 0;
  let delivered = 0;
  for (const connId of set) {
    if (connId === exceptConnId) continue;
    const conn = conns.get(connId);
    if (!conn) continue;
    try {
      conn.socket.send(data);
      delivered++;
    } catch {}
  }
  return delivered;
}

export function sendToUser(userId: string, payload: unknown) {
  const data = JSON.stringify(payload);
  const set = byUser.get(userId);
  if (!set) return 0;
  let delivered = 0;
  for (const connId of set) {
    const conn = conns.get(connId);
    if (!conn) continue;
    try {
      conn.socket.send(data);
      delivered++;
    } catch {}
  }
  return delivered;
}

export function isUserOnline(userId: string): boolean {
  return (byUser.get(userId)?.size ?? 0) > 0;
}

export function connectionsForUser(userId: string): Conn[] {
  const ids = byUser.get(userId);
  if (!ids) return [];
  return [...ids].map((id) => conns.get(id)).filter(Boolean) as Conn[];
}
