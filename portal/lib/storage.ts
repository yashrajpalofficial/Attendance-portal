import { put, del, list as listBlobs } from '@vercel/blob';

export async function uploadToBlob(path: string, data: Blob | ArrayBuffer | string, contentType?: string) {
  return put(path, data, { access: 'public', contentType });
}

export async function deleteFromBlob(url: string) {
  try {
    await del(url);
  } catch {}
}

export { listBlobs };
