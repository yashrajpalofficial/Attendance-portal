// Echo the request headers so we can see exactly what reaches the server
// behind a proxy (Render, nginx, Cloudflare, etc). Safe — reads only.
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const hdrs: Record<string, string> = {};
  req.headers.forEach((v, k) => { hdrs[k] = v; });
  return NextResponse.json({
    method: req.method,
    url: req.url,
    headers: hdrs,
  });
}
export const POST = GET;
