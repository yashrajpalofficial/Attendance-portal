// Authenticated file download — streams from the local filesystem.
//
// Permission model:
//   CUSTOMER  → file.customerId must match user.customerId
//              OR a non-expired FileShare must exist for (fileId, user.id).
//   ADMIN / AGENT → any file.
//
// The storagePath is never exposed to the client. We open the stream
// server-side and pipe the bytes through this route.

import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { openReadStream, statStored } from '@/lib/storage';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try { user = await requireUser(); }
  catch (r) { return r instanceof Response ? r : new Response('Unauthorized', { status: 401 }); }
  const { id } = await params;

  const file = await db.fileItem.findUnique({
    where: { id },
    include: {
      shares: {
        where: { recipientId: user.id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        select: { permission: true },
      },
    },
  });
  if (!file) return new Response('Not found', { status: 404 });

  if (user.role === 'CUSTOMER') {
    const ownTenant = file.customerId === user.customerId;
    const shared = file.shares.length > 0;
    if (!ownTenant && !shared) return new Response('Forbidden', { status: 403 });
  }

  // Confirm the file is actually present. If the DB and FS have drifted
  // (manual deletes on the VPS, for example), surface a clean 404.
  try { await statStored(file.storagePath); }
  catch { return new Response('Not found', { status: 404 }); }

  const stream = openReadStream(file.storagePath);

  const headers = new Headers();
  headers.set('content-type', file.mimeType || 'application/octet-stream');
  headers.set('content-length', String(file.size));
  const inline = /^image\//.test(file.mimeType) || file.mimeType === 'application/pdf';
  headers.set(
    'content-disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');

  // Node Readable → Web ReadableStream for Next.js Response.
  const { Readable } = await import('node:stream');
  // @ts-expect-error — Readable.toWeb exists at runtime
  const webStream: ReadableStream = Readable.toWeb(stream);
  return new Response(webStream, { status: 200, headers });
}
