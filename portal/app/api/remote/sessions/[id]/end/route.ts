import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { broadcastToChannel } from '@/lib/ws-registry';
import { audit } from '@/lib/audit';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const existing = await db.remoteSession.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // Any ADMIN can end a stuck session; an AGENT can only end their own.
  if (admin.role !== 'ADMIN' && existing.operatorId !== admin.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const session = await db.remoteSession.update({
    where: { id }, data: { status: 'ENDED', endedAt: new Date() },
  });
  broadcastToChannel(`rtc:${id}`, { type: 'rtc.end', sessionId: id });
  broadcastToChannel(`agent:${session.agentId}`, { type: 'rtc.end', sessionId: id });
  await audit({
    userId: admin.id, customerId: session.customerId,
    action: 'remote.session.ended', targetType: 'RemoteSession', targetId: id,
  });
  return NextResponse.json({ ok: true });
}
