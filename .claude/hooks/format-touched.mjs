#!/usr/bin/env node
// PostToolUse hook: formats the edited file and typechecks its package (fast feedback).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const path = String(input.tool_input?.file_path ?? '').replace(/\\/g, '/');
if (!/\.(ts|tsx|mjs|js|json|md|css|ya?ml)$/.test(path)) process.exit(0);
const shell = process.platform === 'win32';
const run = (args) => execFileSync('pnpm', args, { stdio: 'pipe', shell, encoding: 'utf8' });
try {
  run(['exec', 'prettier', '--write', '--log-level', 'warn', path]);
} catch {
  /* unsupported file for prettier */
}
const pkg = /\/(apps|packages)\/([^/]+)\//.exec(path);
if (pkg && /\.(ts|tsx)$/.test(path)) {
  try {
    run(['--filter', `./${pkg[1]}/${pkg[2]}`, 'exec', 'tsc', '--noEmit', '--pretty', 'false']);
  } catch (e) {
    console.error(String(e.stdout ?? e).slice(0, 4000));
    process.exit(2);
  }
}
