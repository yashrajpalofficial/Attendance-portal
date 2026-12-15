import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { broadcastToChannel } from '@/lib/ws-registry';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const session = await db.remoteSession.update({
    where: { id }, data: { status: 'ENDED', endedAt: new Date() },
  });
  broadcastToChannel(`rtc:${id}`, { type: 'rtc.end', sessionId: id });
  broadcastToChannel(`agent:${session.agentId}`, { type: 'rtc.end', sessionId: id });
  return NextResponse.json({ ok: true });
}
