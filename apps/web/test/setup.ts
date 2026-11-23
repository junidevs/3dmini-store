import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Node's fetch rejects relative URLs; the browser resolves `/api/...` against the page origin.
const nodeFetch = globalThis.fetch;
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
  nodeFetch(
    typeof input === 'string' && input.startsWith('/') ? new URL(input, location.origin) : input,
    init,
  );

afterEach(() => {
  cleanup();
});
