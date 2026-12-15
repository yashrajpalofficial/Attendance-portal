// Small in-memory token-bucket rate limiter.
//
// Fluid Compute reuses function instances across concurrent requests, so a
// module-level map gives useful per-instance protection against bursts.
// For stricter cross-instance guarantees this would plug into Vercel KV
// (or the new runtime cache). Keep the key space small and the TTL short.

interface Bucket { tokens: number; refilledAt: number }
const BUCKETS = new Map<string, Bucket>();

export interface RateLimitOptions {
  /** Max requests allowed per window. */
  max: number;
  /** Window length in ms. */
  windowMs: number;
}

export function rateLimit(key: string, opts: RateLimitOptions): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  let b = BUCKETS.get(key);
  if (!b) {
    b = { tokens: opts.max, refilledAt: now };
    BUCKETS.set(key, b);
  }
  // Refill linearly.
  const elapsed = now - b.refilledAt;
  if (elapsed >= opts.windowMs) {
    b.tokens = opts.max;
    b.refilledAt = now;
  } else {
    const refill = (elapsed / opts.windowMs) * opts.max;
    b.tokens = Math.min(opts.max, b.tokens + refill);
    b.refilledAt = now;
  }
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return { ok: true, retryAfterMs: 0 };
  }
  const retryAfterMs = Math.ceil((1 - b.tokens) * (opts.windowMs / opts.max));
  return { ok: false, retryAfterMs };
}

/** Derive a stable key from an IP header + bucket name. Use `ipFromHeaders` to read it. */
export function ipFromHeaders(headers: Headers): string {
  const fwd = headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return headers.get('x-real-ip') ?? 'unknown';
}

export function rateLimitResponse(retryAfterMs: number): Response {
  return new Response(JSON.stringify({ error: 'Too many requests' }), {
    status: 429,
    headers: {
      'content-type': 'application/json',
      'retry-after': String(Math.ceil(retryAfterMs / 1000)),
    },
  });
}
