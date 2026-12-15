import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { audit } from '@/lib/audit';

const Body = z.object({
  name: z.string().min(1).max(200),
  parentId: z.string().nullable().optional(),
  customerId: z.string().optional(),
});

export async function POST(req: Request) {
  const user = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const { name, parentId } = parsed.data;

  let customerId: string | null;
  if (user.role === 'CUSTOMER') {
    customerId = user.customerId;
    if (parsed.data.customerId && parsed.data.customerId !== user.customerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else {
    customerId = parsed.data.customerId ?? null;
  }
  if (!customerId) return NextResponse.json({ error: 'customerId required' }, { status: 400 });

  // Nested folder: the parent must exist AND belong to the same tenant.
  if (parentId) {
    const parent = await db.folder.findUnique({ where: { id: parentId } });
    if (!parent || parent.customerId !== customerId) {
      return NextResponse.json({ error: 'Parent folder not found' }, { status: 404 });
    }
  }

  try {
    const folder = await db.folder.create({
      data: { name, parentId: parentId ?? null, customerId, ownerId: user.id },
    });
    await audit({
      userId: user.id,
      customerId,
      action: 'folder.created',
      targetType: 'Folder',
      targetId: folder.id,
    });
    return NextResponse.json({ folder });
  } catch {
    return NextResponse.json({ error: 'Folder name already exists here' }, { status: 409 });
  }
}

const DelBody = z.object({ id: z.string() });

export async function DELETE(req: Request) {
  const user = await requireUser();
  const parsed = DelBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });

  const folder = await db.folder.findUnique({ where: { id: parsed.data.id } });
  if (!folder) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (user.role === 'CUSTOMER' && folder.customerId !== user.customerId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await db.folder.delete({ where: { id: folder.id } });
  return NextResponse.json({ ok: true });
}
