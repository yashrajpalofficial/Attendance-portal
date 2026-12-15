import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const url = new URL(req.url);
  const before = url.searchParams.get('before');
  const take = Math.min(Number(url.searchParams.get('limit') ?? 50), 200);

  const member = await db.chatMember.findUnique({
    where: { roomId_userId: { roomId: id, userId: user.id } },
  });
  if (!member) return NextResponse.json({ error: 'Not a member' }, { status: 403 });

  const messages = await db.chatMessage.findMany({
    where: { roomId: id, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
    orderBy: { createdAt: 'desc' },
    take,
    include: {
      sender: { select: { id: true, displayName: true, role: true } },
    },
  });

  // Mark as read.
  await db.chatMember.update({
    where: { roomId_userId: { roomId: id, userId: user.id } },
    data: { lastReadAt: new Date() },
  });

  return NextResponse.json({ messages: messages.reverse() });
}
