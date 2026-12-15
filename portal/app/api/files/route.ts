import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { deleteFromBlob } from '@/lib/storage';
import { audit } from '@/lib/audit';

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const folderId = url.searchParams.get('folderId');

  const customerId = user.role === 'CUSTOMER' ? user.customerId : url.searchParams.get('customerId');
  if (!customerId) return NextResponse.json({ error: 'customerId required' }, { status: 400 });

  const [folders, files] = await Promise.all([
    db.folder.findMany({
      where: { customerId, parentId: folderId },
      orderBy: { name: 'asc' },
    }),
    db.fileItem.findMany({
      where: { customerId, folderId },
      orderBy: { createdAt: 'desc' },
      include: { owner: { select: { id: true, displayName: true } } },
    }),
  ]);
  return NextResponse.json({ folders, files: files.map((f) => ({ ...f, size: Number(f.size) })) });
}

const DelBody = z.object({ id: z.string() });

export async function DELETE(req: Request) {
  const user = await requireUser();
  const parsed = DelBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });

  const file = await db.fileItem.findUnique({ where: { id: parsed.data.id } });
  if (!file) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Permissions: customer may delete only their own; staff can delete any.
  if (user.role === 'CUSTOMER') {
    if (file.customerId !== user.customerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  await deleteFromBlob(file.blobUrl);
  await db.$transaction([
    db.fileItem.delete({ where: { id: file.id } }),
    db.customer.update({
      where: { id: file.customerId },
      data: { storageBytes: { decrement: file.size } },
    }),
  ]);
  await audit({
    userId: user.id,
    customerId: file.customerId,
    action: 'file.deleted',
    targetType: 'FileItem',
    targetId: file.id,
  });
  return NextResponse.json({ ok: true });
}
