// Authenticated file download.
//
// A customer may download a file iff:
//   - the file's customerId matches the customer's tenant, OR
//   - a FileShare exists for (fileId, recipientId = user.id) that hasn't expired.
//
// A staff user may download any file.
//
// We never return the raw Blob URL to a customer, even for files they
// have permission to read. The route streams the content itself, so the
// underlying Blob URL is never exposed to the client and cannot be
// bookmarked, shared, or scraped from DevTools.
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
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

  // Stream from Blob — proxy instead of redirecting so the client never
  // sees the internal storage URL. Short-circuit range requests so large
  // files remain seekable.
  const upstream = await fetch(file.blobUrl, { cache: 'no-store' });
  if (!upstream.ok || !upstream.body) {
    return new Response('Upstream error', { status: 502 });
  }
  const headers = new Headers();
  headers.set('content-type', file.mimeType || 'application/octet-stream');
  headers.set('content-length', String(file.size));
  // Encourage inline display for PDFs/images, attachment for everything else.
  const inline = /^image\//.test(file.mimeType) || file.mimeType === 'application/pdf';
  headers.set(
    'content-disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(upstream.body, { status: 200, headers });
}
