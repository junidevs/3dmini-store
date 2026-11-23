import { type SetupServer, setupServer } from 'msw/node';
import { type MockOptions, createHandlers } from './handlers.js';

/**
 * Node-side interception (Next.js server, Vitest): every fetch to `options.baseUrl` is answered
 * by the mocks; other requests pass through untouched (`onUnhandledFrame: 'bypass'`, MSW 3).
 */
export function startMockServer(options: MockOptions): SetupServer {
  const server = setupServer(...createHandlers(options));
  server.listen({ onUnhandledFrame: 'bypass' });
  return server;
}
