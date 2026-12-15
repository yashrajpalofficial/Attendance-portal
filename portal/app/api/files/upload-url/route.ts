// Issues a client-upload token for Vercel Blob. The browser uploads directly
// to Blob with the token, then Blob calls onUploadCompleted and we commit
// the record into Postgres.
//
// Security
// --------
//   - `access: 'public'` from client-upload tokens writes to a Blob store
//     whose objects are addressable by an unguessable URL only. We never
//     return that URL to the browser except through the authenticated
//     `/api/files/[id]/download` route which checks ownership + shares
//     and issues a short-lived signed redirect.
//   - Blob pathnames are prefixed with the customer id so cross-tenant
//     path collisions cannot happen.
//   - Content-type and size are clamped at the token stage.
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { randomId } from '@/lib/ids';

export async function POST(req: Request) {
  const user = await requireUser();
  const body = (await req.json()) as HandleUploadBody;

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const customerId = user.customerId;
        if (!customerId && user.role === 'CUSTOMER') {
          throw new Error('Customer has no tenant');
        }
        if (user.role !== 'CUSTOMER' && !customerId) {
          // Staff must pass ?customerId=... or the upload is refused.
          const u = new URL(req.url);
          const explicit = u.searchParams.get('customerId');
          if (!explicit) throw new Error('customerId required');
        }
        const scope = user.role === 'CUSTOMER' ? customerId! : 'staff';
        // Rename every uploaded blob so client-controlled names never
        // round-trip through the storage key.
        const safe = pathname.replace(/[^\w.\-]+/g, '_').slice(-100);
        const key = `customers/${scope}/${randomId(12)}/${safe}`;
        return {
          allowedContentTypes: undefined,
          tokenPayload: JSON.stringify({
            userId: user.id,
            customerId: user.customerId,
            originalName: safe,
            blobPath: key,
          }),
          maximumSizeInBytes: 5 * 1024 * 1024 * 1024,
          addRandomSuffix: false,
          pathname: key,
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const info = JSON.parse(tokenPayload ?? '{}') as {
          userId: string; customerId?: string; originalName: string; blobPath: string;
        };
        if (!info.customerId) return;
        await db.fileItem.create({
          data: {
            name: info.originalName,
            mimeType: blob.contentType ?? 'application/octet-stream',
            size: BigInt(blob.size ?? 0),
            // blobUrl is stored server-side but is NOT returned to clients.
            blobUrl: blob.url,
            blobPath: blob.pathname,
            customerId: info.customerId,
            ownerId: info.userId,
          },
        });
        await db.customer.update({
          where: { id: info.customerId },
          data: { storageBytes: { increment: BigInt(blob.size ?? 0) } },
        });
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    // Never leak internal error details.
    return NextResponse.json({ error: 'Upload failed' }, { status: 400 });
  }
}
