#!/usr/bin/env node
// Storefront without a backend: builds @3dmini/mocks, then runs `next dev` with API_MOCKING=1 so
// MSW answers every api call (recorded fixtures + simulated cart/checkout). Cross-platform.
// Usage: pnpm dev:mock   (PORT=3000; pick a failure mode with the `mock-scenario` cookie)
import { spawnSync, spawn } from 'node:child_process';

const shell = process.platform === 'win32';
const built = spawnSync('pnpm', ['--filter', '@3dmini/mocks', 'build'], {
  stdio: 'inherit',
  shell,
});
if (built.status !== 0) process.exit(built.status ?? 1);
const child = spawn(
  'pnpm',
  ['--filter', '@3dmini/web', 'exec', 'next', 'dev', '--port', process.env.PORT ?? '3000'],
  { stdio: 'inherit', shell, env: { ...process.env, API_MOCKING: '1' } },
);
child.on('exit', (code) => process.exit(code ?? 0));
