#!/usr/bin/env node
// Cost-attack drill (MASTER_PROMPT <security>, S11 hardening): bursts against the endpoints that
// cost money or e-mail quota and checks that the app answers 429 (rate limit) before the burst
// ends, and that uploads / bodies above the caps are refused. Run against local or staging only.
//   node scripts/cost-drill.mjs        (WEB=http://localhost:3000)
const WEB = process.env.WEB ?? 'http://localhost:3000';

let failed = 0;
function report(ok, label, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` - ${detail}` : ''}`);
  if (!ok) failed += 1;
}

async function burst(label, n, request, expectLimitWithin) {
  let first429 = null;
  const statuses = new Map();
  for (let i = 1; i <= n; i += 1) {
    const res = await request(i);
    statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
    if (res.status === 429 && first429 === null) first429 = i;
    if (res.status >= 500) {
      report(false, label, `5xx on request ${i}`);
      return;
    }
  }
  const summary = [...statuses].map(([s, c]) => `${s}x${c}`).join(' ');
  report(
    first429 !== null && first429 <= expectLimitWithin,
    label,
    `first 429 at #${first429 ?? '-'} (${summary})`,
  );
}

const json = (path, body, extra = {}) =>
  fetch(`${WEB}/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...extra },
    body: JSON.stringify(body),
  });

const marker = Date.now();
await burst(
  'magic link e-mails (auth 5/min)',
  12,
  (i) => json('/auth/magic-link', { email: `drill+${marker}-${i}@example.com`, locale: 'pl' }),
  6,
);
await burst(
  'coupon brute force (coupon 10/min)',
  20,
  (i) => json('/cart/coupon', { code: `GUESS${marker % 1000}${i}` }),
  11,
);
await burst(
  'contact form tickets (support 5/min)',
  12,
  (i) =>
    json('/support/tickets', {
      email: `drill+${marker}@example.com`,
      topic: 'other',
      subject: `Drill ${i}`,
      message: 'Cost drill - automated rate limit check.',
    }),
  6,
);
await burst(
  'order lookup enumeration (lookup 10/min)',
  20,
  (i) => json('/orders/lookup', { number: `3DM-2026-${900000 + i}`, email: 'nobody@example.com' }),
  11,
);
await burst(
  'checkout attempts (checkout 10/min)',
  20,
  () => json('/checkout', { email: 'x' }, { 'idempotency-key': crypto.randomUUID() }),
  11,
);

// Oversized bodies are refused before they reach the api.
const big = await fetch(`${WEB}/api/cart/lines`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ pad: 'x'.repeat(300_000) }),
});
report(big.status === 413, 'oversized JSON body refused', `status ${big.status}`);

// Unbounded list queries are capped.
const list = await fetch(`${WEB}/api/products?locale=pl&limit=100000`);
report(
  list.status === 400,
  'list limit is capped (limit=100000 rejected)',
  `status ${list.status}`,
);

// Admin is never reachable through the storefront proxy.
const adminProbe = await fetch(`${WEB}/api/admin/orders`);
report(
  adminProbe.status === 404,
  'admin api not exposed via storefront',
  `status ${adminProbe.status}`,
);

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll cost-drill checks passed.');
process.exit(failed ? 1 : 0);
