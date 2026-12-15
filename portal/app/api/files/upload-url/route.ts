// Issues a client-upload token for Vercel Blob. The browser uploads directly
// to Blob with that token, then calls /api/files/commit to register the file.
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';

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
        // Namespace blob paths by customer to avoid collisions across tenants.
        const scope = user.role === 'CUSTOMER' ? customerId! : 'admin';
        return {
          allowedContentTypes: undefined, // any
          tokenPayload: JSON.stringify({
            userId: user.id,
            customerId: user.customerId,
            pathname: `customers/${scope}/${pathname}`,
          }),
          maximumSizeInBytes: 5 * 1024 * 1024 * 1024, // 5 GiB
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const info = JSON.parse(tokenPayload ?? '{}');
        if (!info.customerId) return;
        await db.fileItem.create({
          data: {
            name: blob.pathname.split('/').pop() ?? 'file',
            mimeType: blob.contentType ?? 'application/octet-stream',
            size: BigInt(blob.size ?? 0),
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 400 },
    );
  }
}
