// Local filesystem storage. Files land under DATA_DIR/uploads, which the
// custom Node server (server.js) creates on boot. Storage paths are
// customer-scoped, so one tenant can never read another's blobs by guessing
// an id — we also check ownership at the API layer.
//
// The ONLY way a stored file leaves the server is through
// /api/files/[id]/download, which checks the caller against FileItem.customerId
// or a FileShare row before streaming the bytes. The storagePath is never
// returned to the browser.

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile, unlink, stat, rename } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';

export function dataDir(): string {
  // server.js sets DATA_DIR before Next boots; fall back to ./data for dev.
  return process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
}

function uploadsDir(): string {
  return path.join(dataDir(), 'uploads');
}

// Build a safe relative storage path. The path layout is:
//   <customerId>/<yyyy>/<mm>/<random>.<ext>
// customerId is the only part that comes from caller context; nothing
// from the user is ever used in the path (filename is kept only in the DB).
export function makeStoragePath(customerId: string, filename: string): string {
  const safeCust = customerId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const now = new Date();
  const y = String(now.getUTCFullYear());
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const ext = path.extname(filename || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  const rand = randomBytes(16).toString('hex');
  return path.join(safeCust, y, m, `${rand}${ext}`);
}

export function resolveStoragePath(storagePath: string): string {
  // Guard against path traversal. The DB column stores a relative path we
  // generated ourselves, but defense in depth: refuse anything that resolves
  // outside uploadsDir().
  const base = uploadsDir();
  const abs = path.resolve(base, storagePath);
  if (!abs.startsWith(base + path.sep) && abs !== base) {
    throw new Error('refused: path escape');
  }
  return abs;
}

export async function saveStream(storagePath: string, data: Buffer | Uint8Array): Promise<{ size: number; sha256: string }> {
  const abs = resolveStoragePath(storagePath);
  await mkdir(path.dirname(abs), { recursive: true });
  // Write to a .tmp then rename, so a crash mid-write never leaves a half
  // file visible to a download.
  const tmp = `${abs}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, abs);
  const sha256 = createHash('sha256').update(data).digest('hex');
  return { size: data.byteLength, sha256 };
}

export async function deleteStored(storagePath: string): Promise<void> {
  try {
    await unlink(resolveStoragePath(storagePath));
  } catch (e) {
    // Missing file isn't an error — DB and FS can drift during restore.
    const code = (e as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') throw e;
  }
}

export async function statStored(storagePath: string) {
  return stat(resolveStoragePath(storagePath));
}

export function openReadStream(storagePath: string) {
  return createReadStream(resolveStoragePath(storagePath));
}
