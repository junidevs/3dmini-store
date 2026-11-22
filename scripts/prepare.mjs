// Installs git hooks locally; does nothing in CI or Docker builds (no .git directory).
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

if (process.env.CI || !existsSync('.git')) process.exit(0);
try {
  execSync('pnpm exec lefthook install', { stdio: 'inherit' });
} catch {
  console.warn('lefthook install failed - run `pnpm exec lefthook install` manually');
}
