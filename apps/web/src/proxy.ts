import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';

const handleI18nRouting = createMiddleware(routing);

/**
 * Per-request CSP nonce (MASTER_PROMPT <security>, Next.js 16 proxy.ts) + next-intl routing.
 * The nonce and CSP are set on the request headers before next-intl runs; next-intl copies
 * request headers into its rewrite, so Next.js can apply the nonce while rendering.
 * Stripe origins are allowed for the hosted Checkout redirect; GTM / GA4 / PostHog only when set.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  // Analytics origins are allowed only when configured (scripts still load only after consent).
  const ga4 =
    process.env.GA4_MEASUREMENT_ID || process.env.GTM_CONTAINER_ID
      ? ' https://www.googletagmanager.com https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com'
      : '';
  const posthog = process.env.POSTHOG_HOST ? ` ${new URL(process.env.POSTHOG_HOST).origin}` : '';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' https://js.stripe.com${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' blob: data:${ga4}`,
    "font-src 'self'",
    `connect-src 'self' blob: https://api.stripe.com${ga4}${posthog}`,
    'frame-src https://js.stripe.com https://hooks.stripe.com',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const response = handleI18nRouting(new NextRequest(request, { headers }));
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api|_next/static|_next/image|media|healthz|favicon.ico|robots.txt|sitemap.xml|feeds|indexnow-key.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
