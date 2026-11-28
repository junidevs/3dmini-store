#!/usr/bin/env node
// Module boundary check (AGENTS.md "a module never writes another module's tables", ADR-0031).
// Every table has exactly one owning context; every source file belongs to one context. A write
// (Drizzle insert/update/delete or raw INSERT/UPDATE/DELETE SQL) from a file to a table owned by
// another context is a violation. Existing violations are frozen in
// docs/architecture/boundary-baseline.json (a ratchet): new ones fail, fixed ones must be
// removed from the baseline (run with --update after a refactor).
//   node scripts/check-boundaries.mjs            # check (CI, pre-push)
//   node scripts/check-boundaries.mjs --update   # rewrite the baseline (review the diff!)
//   node scripts/check-boundaries.mjs --report   # per-context summary
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const BASELINE = join(ROOT, 'docs/architecture/boundary-baseline.json');

/** Owning context of every table (Drizzle export name). Keep in sync with docs/architecture. */
const OWNERS = {
  catalog: [
    'categories',
    'categoryTranslations',
    'categoryThemes',
    'products',
    'productTranslations',
    'variants',
    'mediaAssets',
    'productMedia',
    'productViewsDaily',
  ],
  pricing: ['variantPrices', 'priceHistory', 'vatRates'],
  inventory: ['inventoryLevels', 'stockMovements', 'stockReservations'],
  orders: ['carts', 'cartLines', 'coupons', 'orders', 'orderLines', 'orderLineEvents'],
  payments: ['payments', 'refunds', 'processedWebhookEvents', 'payouts', 'payoutItems'],
  fulfilment: ['shipments', 'packagingItems', 'eprRegistrations'],
  production: ['printers', 'resins', 'printJobs'],
  identity: ['customers', 'magicLinks', 'passkeys', 'webauthnChallenges', 'sessions', 'staffUsers'],
  account: ['wishlistItems', 'stockAlerts', 'customerAddresses'],
  returns: ['withdrawals', 'claims'],
  support: ['tickets', 'ticketMessages', 'cannedReplies', 'adminTasks'],
  finance: ['variantCosts', 'invoices', 'creditNotes', 'costEntries'],
  reviews: ['productReviews'],
  pages: ['pages', 'pageVersions'],
  platform: ['markets', 'platformSettings', 'platformSettingVersions', 'featureFlags'],
  notifications: ['notificationsLog'],
  // Shared infrastructure, written through helpers by every context (audit, outbox, inbox).
  system: ['auditLogs', 'outboxEvents', 'inboxEvents', 'idempotencyKeys'],
};

/** Context of a source file (first match wins). Files that match nothing are not checked. */
const FILE_CONTEXT = [
  [/apps\/api\/src\/modules\/catalog\//, 'catalog'],
  [/apps\/api\/src\/modules\/admin\/admin-(catalog|media)\./, 'catalog'],
  [/apps\/api\/src\/modules\/admin\/admin-platform\./, 'platform'],
  [/apps\/api\/src\/modules\/admin\/admin-reviews\./, 'reviews'],
  [/apps\/api\/src\/modules\/admin\/admin-ops\./, 'back-office'],
  [/apps\/api\/src\/modules\/admin\/admin-launch\./, 'back-office'],
  [/apps\/api\/src\/modules\/admin\/admin\.(controller|guard)\./, 'back-office'],
  [/apps\/api\/src\/modules\/shop\//, 'orders'],
  [/apps\/api\/src\/modules\/payments\//, 'payments'],
  [/apps\/api\/src\/modules\/identity\//, 'identity'],
  [/apps\/api\/src\/modules\/account\//, 'account'],
  [/apps\/api\/src\/modules\/support\//, 'support'],
  [/apps\/api\/src\/modules\/reviews\//, 'reviews'],
  [/apps\/api\/src\/modules\/pages\//, 'pages'],
  [/apps\/api\/src\/modules\/(settings|markets)\//, 'platform'],
  [/apps\/api\/src\/modules\/audit\//, 'system'],
  [/apps\/api\/src\/common\//, 'system'],
  [/apps\/worker\/src\/assets\//, 'catalog'],
  [/apps\/worker\/src\/(consumers|outbox-relay|boss)\.service\./, 'system'],
  [/apps\/worker\/src\/invoicing\./, 'finance'],
  [/apps\/worker\/src\/notifications\.service\./, 'notifications'],
  [/apps\/worker\/src\/(launch|schedules)\.service\./, 'worker-jobs'],
];

const SCAN = ['apps/api/src', 'apps/worker/src'];
const SKIP = /\.(test|int\.test|test-util)\.ts$/;

const tableOwner = new Map();
const sqlOwner = new Map();
for (const [ctx, tables] of Object.entries(OWNERS)) {
  for (const t of tables) {
    tableOwner.set(t, ctx);
    sqlOwner.set(
      t.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      ctx,
    );
  }
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (p.endsWith('.ts') && !SKIP.test(p)) yield p;
  }
}

function contextOf(path) {
  for (const [re, ctx] of FILE_CONTEXT) if (re.test(path)) return ctx;
  return null;
}

const found = new Map(); // "file|table" -> count
for (const base of SCAN) {
  for (const abs of files(join(ROOT, base))) {
    const path = relative(ROOT, abs).split(sep).join('/');
    const ctx = contextOf(path);
    if (!ctx) continue;
    const src = readFileSync(abs, 'utf8');
    const hits = [];
    for (const m of src.matchAll(/\.(?:insert|update|delete)\(\s*(?:s\.)?([a-zA-Z]+)\s*\)/g))
      if (tableOwner.has(m[1])) hits.push([m[1], tableOwner.get(m[1])]);
    for (const m of src.matchAll(/\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"?([a-z_]+)"?/g))
      if (sqlOwner.has(m[1])) hits.push([m[1], sqlOwner.get(m[1])]);
    for (const [table, owner] of hits) {
      if (owner === ctx || owner === 'system') continue;
      const key = `${path}|${table}`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }
}

const current = Object.fromEntries([...found.entries()].sort(([a], [b]) => a.localeCompare(b)));
if (process.argv.includes('--update')) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  console.log(
    `baseline written: ${String(Object.keys(current).length)} known cross-context writes`,
  );
  process.exit(0);
}
if (process.argv.includes('--report')) {
  const byCtx = {};
  for (const key of Object.keys(current)) {
    const [file, table] = key.split('|');
    const ctx = contextOf(file);
    byCtx[ctx] ??= new Set();
    byCtx[ctx].add(`${table} (${tableOwner.get(table) ?? sqlOwner.get(table)})`);
  }
  for (const [ctx, set] of Object.entries(byCtx)) console.log(`${ctx}: ${[...set].join(', ')}`);
}

let baseline = {};
try {
  baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
} catch {
  baseline = {};
}
const added = Object.keys(current).filter((k) => !(k in baseline));
const fixed = Object.keys(baseline).filter((k) => !(k in current));
if (fixed.length > 0) {
  console.error('Fixed cross-context writes - remove them from the baseline (--update):');
  for (const k of fixed) console.error(`  - ${k.replace('|', ' -> ')}`);
}
if (added.length > 0) {
  console.error("New cross-context writes (a module must not write another module's tables):");
  for (const k of added) {
    const [file, table] = k.split('|');
    console.error(
      `  + ${file} writes ${table} (owned by ${tableOwner.get(table) ?? sqlOwner.get(table)})`,
    );
  }
  console.error(
    'Publish an event or call the owning module instead (docs/architecture/modules.md).',
  );
}
if (added.length > 0 || fixed.length > 0) process.exit(1);
console.log(
  `module boundaries ok (${String(Object.keys(current).length)} known cross-context writes in the baseline)`,
);
