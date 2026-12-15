import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser, requireAdmin } from '@/lib/auth';
import { sendNotification } from '@/lib/notifications';

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const unreadOnly = url.searchParams.get('unread') === '1';
  const notifications = await db.notification.findMany({
    where: { userId: user.id, ...(unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return NextResponse.json({ notifications });
}

const Body = z.object({
  userId: z.string().optional(),
  customerId: z.string().optional(),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(2000),
  severity: z.enum(['INFO', 'SUCCESS', 'WARNING', 'ERROR']).default('INFO'),
  channel: z.enum(['IN_APP', 'PUSH', 'AGENT_SILENT', 'AGENT_TOAST']).default('IN_APP'),
  style: z.record(z.string(), z.unknown()).optional(),
  linkUrl: z.string().url().optional(),
});

export async function POST(req: Request) {
  await requireAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const result = await sendNotification(parsed.data);
  return NextResponse.json(result);
}
