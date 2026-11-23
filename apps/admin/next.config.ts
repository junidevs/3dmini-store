import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  poweredByHeader: false,
  // AGENTS.md is maintained by hand (it already points to node_modules/next/dist/docs).
  agentRules: false,
  reactStrictMode: true,
  // CSV imports, pack-out photos and new-product media (poster + gallery + GLB up to 25 MB)
  // go through Server Actions; the api validates and re-encodes every file. The request passes
  // src/proxy.ts first, whose own body cap (default 10 MB) truncates larger forms, so both match.
  experimental: { serverActions: { bodySizeLimit: '80mb' }, proxyClientMaxBodySize: '80mb' },
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
        ],
      },
    ]),
};

export default config;
