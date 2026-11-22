// Pins every dependency in workspace package.json files to the newest version that is at least
// MIN_AGE_DAYS old and within the same major as the currently requested version
// (matches pnpm `minimumReleaseAge`, ADR-0003). Usage: node scripts/pin-mature.mjs [--dry]
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MIN_AGE_DAYS = 3;
const dry = process.argv.includes('--dry');
const cutoff = Date.now() - MIN_AGE_DAYS * 86_400_000;
const isWin = process.platform === 'win32';

const manifests = ['package.json'];
for (const dir of ['apps', 'packages']) {
  if (!existsSync(dir)) continue;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name, 'package.json');
    if (existsSync(p)) manifests.push(p);
  }
}

const cache = new Map();
function times(pkg) {
  if (!cache.has(pkg)) {
    const out = execFileSync(isWin ? 'pnpm.cmd' : 'pnpm', ['view', pkg, 'time', '--json'], {
      encoding: 'utf8',
      shell: isWin,
    });
    cache.set(pkg, JSON.parse(out));
  }
  return cache.get(pkg);
}

const semver = (v) => v.split('.').map((x) => Number.parseInt(x, 10));
const cmp = (a, b) => {
  const [x, y] = [semver(a), semver(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

for (const file of manifests) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  let changed = false;
  for (const field of ['dependencies', 'devDependencies']) {
    for (const [name, spec] of Object.entries(json[field] ?? {})) {
      if (spec.startsWith('workspace:')) continue;
      const wanted = spec.replace(/^[\^~]/, '');
      const major = semver(wanted)[0];
      const candidates = Object.entries(times(name))
        .filter(([v]) => /^\d+\.\d+\.\d+$/.test(v))
        .filter(
          ([v, t]) => semver(v)[0] === major && Date.parse(t) <= cutoff && cmp(v, wanted) <= 0,
        )
        .map(([v]) => v)
        .sort(cmp);
      const best = candidates.at(-1);
      if (!best) {
        console.warn(`${file}: ${name}@${spec} - no mature version in major ${major}`);
        continue;
      }
      if (best !== spec) {
        console.log(`${file}: ${name} ${spec} -> ${best}`);
        json[field][name] = best;
        changed = true;
      }
    }
  }
  if (changed && !dry) writeFileSync(file, JSON.stringify(json, null, 2) + '\n');
}
