import type { NextConfig } from 'next';

// Security headers live in middleware.ts so they can be set once and
// also respond to request properties (e.g. per-path CSP).
const config: NextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: { bodySizeLimit: '20mb' },
  },
  // Keep the Server Actions origin list strict — only our own origin.
  // When deploying behind a custom domain, set NEXT_PUBLIC_PORTAL_URL.
  poweredByHeader: false,
};

export default config;
