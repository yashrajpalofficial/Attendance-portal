import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function GET() {
  const user = await requireUser();
  const memberships = await db.chatMember.findMany({
    where: { userId: user.id },
    include: {
      room: {
        include: {
          members: { include: { user: { select: { id: true, displayName: true, role: true } } } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      },
    },
    orderBy: { room: { lastMessageAt: 'desc' } },
  });
  return NextResponse.json({
    rooms: memberships.map((m) => ({
      id: m.room.id,
      kind: m.room.kind,
      name: m.room.name,
      customerId: m.room.customerId,
      members: m.room.members.map((x) => x.user),
      lastMessage: m.room.messages[0] ?? null,
      lastReadAt: m.lastReadAt,
      unread: 0, // computed client-side from message timestamps
    })),
  });
}

const CreateBody = z.object({
  kind: z.enum(['DM', 'GROUP', 'CUSTOMER', 'SUPPORT']),
  name: z.string().max(100).optional(),
  memberIds: z.array(z.string()).min(1).max(100),
  customerId: z.string().optional(),
});

export async function POST(req: Request) {
  const user = await requireUser();
  const parsed = CreateBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const { kind, name, memberIds, customerId } = parsed.data;
  const members = Array.from(new Set([user.id, ...memberIds]));

  // Permissions: customers can only chat with staff or other users in their own customer.
  if (user.role === 'CUSTOMER') {
    const otherUsers = await db.user.findMany({
      where: { id: { in: members.filter((id) => id !== user.id) } },
    });
    for (const u of otherUsers) {
      const allowed = u.role !== 'CUSTOMER' || u.customerId === user.customerId;
      if (!allowed) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
    }
  }

  const room = await db.chatRoom.create({
    data: {
      kind,
      name,
      customerId: customerId ?? (user.role === 'CUSTOMER' ? user.customerId : undefined),
      members: { create: members.map((id) => ({ userId: id })) },
    },
  });

  return NextResponse.json({ id: room.id });
}
