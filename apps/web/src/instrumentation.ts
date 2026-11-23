/**
 * Next.js startup hook. With `API_MOCKING=1` (local development only) every server-side fetch to
 * the api - RSC data and the /api/* proxy alike - is answered by the MSW handlers in
 * `@3dmini/mocks`, so the storefront runs without Postgres, the api or the worker.
 * The import is ignored by the bundler: the mocks never ship in a production build.
 */
export async function register(): Promise<void> {
  if (process.env.API_MOCKING !== '1' || process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production') {
    throw new Error('API_MOCKING=1 is a development tool and is refused in production');
  }
  const mocks = (await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ '@3dmini/mocks/node'
  )) as typeof import('@3dmini/mocks/node');
  const api = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
  mocks.startMockServer({ baseUrl: `${api}/v1`, latencyMs: 150 });
  console.info(
    `[mocks] MSW answers ${api}/v1/* (scenario via x-mock-scenario / mock-scenario cookie)`,
  );
}
