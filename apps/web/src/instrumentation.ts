/**
 * Next.js startup hook.
 * 1. Validates the server env (ADR-0031): an invalid deploy fails at boot and the health check
 *    rolls it back, instead of failing on the first request.
 * 2. With `API_MOCKING=1` (local development only) every server-side fetch to the api - RSC data
 *    and the /api/* proxy alike - is answered by the MSW handlers in `@3dmini/mocks`, so the
 *    storefront runs without Postgres, the api or the worker. The import is ignored by the
 *    bundler: the mocks never ship in a production build.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { env } = await import('./env');
  if (env.API_MOCKING !== '1') return;
  if (env.NODE_ENV === 'production' || env.APP_ENV === 'production') {
    throw new Error('API_MOCKING=1 is a development tool and is refused in production');
  }
  const mocks = (await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ '@3dmini/mocks/node'
  )) as typeof import('@3dmini/mocks/node');
  mocks.startMockServer({ baseUrl: `${env.API_INTERNAL_URL}/v1`, latencyMs: 150 });
  console.info(
    `[mocks] MSW answers ${env.API_INTERNAL_URL}/v1/* (scenario via x-mock-scenario / mock-scenario cookie)`,
  );
}
