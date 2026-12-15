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

  // Customers can only browse their own tenant. Staff must pass an explicit
  // customerId. Any attempt to pass another tenant's id as a customer is rejected.
  let customerId: string | null;
  if (user.role === 'CUSTOMER') {
    customerId = user.customerId;
    const asked = url.searchParams.get('customerId');
    if (asked && asked !== user.customerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else {
    customerId = url.searchParams.get('customerId');
  }
  if (!customerId) return NextResponse.json({ error: 'customerId required' }, { status: 400 });

  // If a folderId is supplied, confirm it belongs to the same tenant.
  if (folderId) {
    const f = await db.folder.findUnique({ where: { id: folderId } });
    if (!f || f.customerId !== customerId) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
  }

  const [folders, files] = await Promise.all([
    db.folder.findMany({
      where: { customerId, parentId: folderId },
      orderBy: { name: 'asc' },
    }),
    db.fileItem.findMany({
      where: { customerId, folderId },
      orderBy: { createdAt: 'desc' },
      // Deliberately NO blobUrl / blobPath in the projection — those are
      // internal storage keys. Downloads go through /api/files/[id]/download.
      select: {
        id: true, name: true, mimeType: true, size: true,
        createdAt: true, updatedAt: true,
        owner: { select: { id: true, displayName: true } },
      },
    }),
  ]);
  return NextResponse.json({
    folders,
    files: files.map((f) => ({ ...f, size: Number(f.size) })),
  });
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
