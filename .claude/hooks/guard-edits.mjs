#!/usr/bin/env node
// PreToolUse hook (MASTER_PROMPT <agent_setup>): blocks edits to applied migrations and .env files.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const path = String(input.tool_input?.file_path ?? input.tool_input?.path ?? '').replace(
  /\\/g,
  '/',
);
const appliedMigration =
  /packages\/db\/drizzle\/\d{4}_[^/]+\.sql$/.test(path) ||
  /packages\/db\/drizzle\/meta\//.test(path);
const envFile = /(^|\/)\.env(\.[^/]*)?$/.test(path) && !path.endsWith('.env.example');
if (appliedMigration && !process.env.ALLOW_MIGRATION_EDIT) {
  console.error('Applied migrations are immutable - add a new migration with `pnpm db:generate`.');
  process.exit(2);
}
if (envFile || /(^|\/)secrets\//.test(path)) {
  console.error('Editing .env files and secrets/ is not allowed for agents.');
  process.exit(2);
}
