// Blocks edits to migrations that already exist on the default branch (applied migrations are
// immutable - ADR-0005). New migration files are allowed.
import { execSync } from 'node:child_process';

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let base;
try {
  base = sh('git merge-base HEAD origin/main');
} catch {
  process.exit(0); // no remote yet
}
const changed = sh(`git diff --cached --name-status ${base} -- packages/db/drizzle`)
  .split('\n')
  .filter(Boolean)
  .filter((line) => /^[MD]\s/.test(line) && /\.sql$/.test(line));
if (changed.length > 0) {
  console.error('Applied migrations must not be modified or deleted:\n' + changed.join('\n'));
  process.exit(1);
}
