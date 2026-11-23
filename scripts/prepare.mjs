// Installs git hooks and links the shared agent skills; does nothing in CI or Docker builds.
import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

if (process.env.CI || !existsSync('.git')) process.exit(0);
try {
  execSync('pnpm exec lefthook install', { stdio: 'inherit' });
} catch {
  console.warn('lefthook install failed - run `pnpm exec lefthook install` manually');
}

// One source of truth for Claude Code and Cursor (MASTER_PROMPT <agent_setup>):
// .agents/skills is linked as .claude/skills and .cursor/skills (junctions on Windows).
for (const link of ['.claude/skills', '.cursor/skills']) {
  try {
    lstatSync(link);
    continue;
  } catch {
    /* missing - create */
  }
  try {
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(resolve('.agents/skills'), link, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    console.warn(`could not link ${link}: ${String(error)}`);
  }
}
