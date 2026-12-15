// Multipart file upload. Replaces the Vercel Blob client-upload flow.
// The browser POSTs a FormData with:
//   - file          (Blob)   required
//   - folderId      (string) optional
//   - customerId    (string) required when staff uploads for a customer
//
// Rules
// -----
//   * CUSTOMER uploads go to their own customerId. Any customerId field sent
//     by them is ignored.
//   * ADMIN/AGENT must pass customerId — it's checked to exist.
//   * Max body size is clamped at the route level and again when writing.
//   * The storage path is generated server-side; the client-supplied filename
//     is kept only in the FileItem.name column, not on disk.

import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { makeStoragePath, saveStream } from '@/lib/storage';
import { rateLimit, rateLimitResponse, ipFromHeaders } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GiB hard cap

export async function POST(req: Request) {
  let user;
  try { user = await requireUser(); }
  catch (r) { return r instanceof Response ? r : new Response('Unauthorized', { status: 401 }); }

  // Rate-limit per-user: 100 uploads per 5 minutes.
  const rl = rateLimit(`upload:${user.id}`, { max: 100, windowMs: 5 * 60_000 });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterMs);

  // Short-circuit a large upload before we read the whole body into memory.
  const declaredLen = Number(req.headers.get('content-length') || 0);
  if (declaredLen && declaredLen > MAX_BYTES) {
    return NextResponse.json({ error: 'file too large' }, { status: 413 });
  }

  // Cheap per-IP check too, so a single compromised cookie can't be spun
  // up on 50 boxes to DoS the server.
  const ipRl = rateLimit(`upload:ip:${ipFromHeaders(req.headers)}`, { max: 300, windowMs: 5 * 60_000 });
  if (!ipRl.ok) return rateLimitResponse(ipRl.retryAfterMs);

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'multipart body required' }, { status: 400 });
  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'file field missing' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'file too large' }, { status: 413 });
  }

  // Resolve tenant.
  let customerId = user.customerId;
  if (user.role !== 'CUSTOMER') {
    customerId = String(form.get('customerId') || '') || null;
    if (!customerId) return NextResponse.json({ error: 'customerId required' }, { status: 400 });
    const t = await db.customer.findUnique({ where: { id: customerId } });
    if (!t) return NextResponse.json({ error: 'customer not found' }, { status: 404 });
  }
  if (!customerId) return NextResponse.json({ error: 'no tenant' }, { status: 400 });

  // Optional folder — belongs to the same customer.
  const folderIdRaw = form.get('folderId');
  let folderId: string | null = null;
  if (typeof folderIdRaw === 'string' && folderIdRaw) {
    const folder = await db.folder.findUnique({ where: { id: folderIdRaw } });
    if (!folder || folder.customerId !== customerId) {
      return NextResponse.json({ error: 'invalid folder' }, { status: 400 });
    }
    folderId = folder.id;
  }

  const displayName = (file.name || 'untitled').slice(0, 255);
  const storagePath = makeStoragePath(customerId, displayName);
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: 'file too large' }, { status: 413 });
  }
  const { size, sha256 } = await saveStream(storagePath, buf);

  const row = await db.fileItem.create({
    data: {
      name: displayName,
      mimeType: file.type || 'application/octet-stream',
      size: BigInt(size),
      sha256,
      storagePath,
      customerId,
      folderId,
      ownerId: user.id,
    },
  });
  await db.customer.update({
    where: { id: customerId },
    data: { storageBytes: { increment: BigInt(size) } },
  });

  // Never return storagePath to the client.
  return NextResponse.json({
    id: row.id,
    name: row.name,
    size: Number(size),
    mimeType: row.mimeType,
    folderId: row.folderId,
    createdAt: row.createdAt,
  });
}
