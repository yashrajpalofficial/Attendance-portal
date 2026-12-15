import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

export function randomId(bytes = 24): string {
  const buf = randomBytes(bytes);
  let out = '';
  for (const b of buf) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** 8-group human-readable key like "A4KP-9N3R-X2FD-8M7Q" */
export function readableKey(groups = 4, perGroup = 4): string {
  const parts: string[] = [];
  const buf = randomBytes(groups * perGroup);
  for (let g = 0; g < groups; g++) {
    let s = '';
    for (let i = 0; i < perGroup; i++) {
      s += ALPHABET[buf[g * perGroup + i] % ALPHABET.length];
    }
    parts.push(s);
  }
  return parts.join('-');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
