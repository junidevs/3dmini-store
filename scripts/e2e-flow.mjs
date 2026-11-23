#!/usr/bin/env node
// End-to-end purchase flow against the running Docker stack (storefront proxy + admin api):
// cart -> checkout -> payment simulator -> order page -> production -> shipping -> delivery
// -> withdrawal -> goods received -> refund. Exits non-zero on the first failed step.
// Usage: node scripts/e2e-flow.mjs   (WEB=http://localhost:3000 API=http://localhost:4000)

const WEB = process.env.WEB ?? 'http://localhost:3000';
const API = process.env.API ?? 'http://localhost:4000';
const jar = new Map();

function remember(res) {
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(';');
    const [name, ...rest] = pair.split('=');
    jar.set(name.trim(), rest.join('='));
  }
}
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

async function call(base, method, path, body, extra = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      cookie: cookie(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  remember(res);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

let step = 0;
function check(label, ok, detail) {
  step += 1;
  if (!ok) {
    console.error(`FAIL ${step}. ${label}`, detail ?? '');
    process.exit(1);
  }
  console.log(`ok   ${step}. ${label}`);
}

const web = (m, p, b, h) => call(WEB, m, `/api${p}`, b, h);
const admin = (m, p, b) => call(API, m, `/v1/admin${p}`, b);

const list = await web('GET', '/products?locale=pl&limit=50');
const product = list.data.items.find((p) => p.availability === 'in_stock' && !p.isLimited);
check('catalog has an in-stock product', Boolean(product));
const detail = await web('GET', `/products/${product.slug}?locale=pl`);
const variant = detail.data.variants.find((v) => v.available > 0);
check('product has an available variant', Boolean(variant));

const added = await web('POST', '/cart/lines', { variantId: variant.id, quantity: 1 });
check('add to cart', added.status === 201 || added.status === 200, added.data);
check('cart cookie set', jar.has('cart'));
const cart = await web('GET', '/cart');
check(
  'cart has the line with a server price',
  cart.data.lines.length === 1 && cart.data.pricing.totalMinor > 0,
);

const options = await web('GET', '/checkout/options');
check(
  'checkout enabled with shipping methods',
  options.data.checkoutEnabled && options.data.shipping.length > 0,
);
const courier = options.data.shipping.find((m) => !m.pickupPoint);
const summary = await web('GET', `/checkout/summary?shipping=${courier.id}&cod=0`);
check(
  'summary includes shipping',
  summary.data.pricing.totalMinor >= cart.data.pricing.subtotalMinor,
);

const email = `e2e+${Date.now()}@example.com`;
const order = await web(
  'POST',
  '/checkout',
  {
    email,
    address: {
      name: 'Jan Testowy',
      line1: 'ul. Testowa 1',
      city: 'Warszawa',
      postalCode: '00-001',
      countryCode: 'PL',
    },
    shippingMethod: courier.id,
    paymentMethod: 'blik',
    consents: { terms: true, marketing: false },
    locale: 'pl',
  },
  { 'idempotency-key': crypto.randomUUID() },
);
check(
  'checkout creates the order',
  order.status === 201 && order.data.number && order.data.payment,
  order.data,
);
const { number, lookupToken, payment } = order.data;

const sig = new URL(payment.url, WEB).searchParams.get('s');
const payPage = await fetch(`${WEB}${payment.url}&t=${lookupToken}&n=${number}`);
check('payment simulator page renders', payPage.status === 200);
const paid = await call(API, 'POST', `/v1/payments/simulator/${payment.id}/complete`, {
  s: sig,
  outcome: 'success',
});
check('payment succeeds', paid.status === 200 && paid.data.status === 'succeeded', paid.data);
const again = await call(API, 'POST', `/v1/payments/simulator/${payment.id}/complete`, {
  s: sig,
  outcome: 'success',
});
check('payment completion is idempotent', again.status === 200);

let view = await web('GET', `/orders/${number}?t=${lookupToken}`);
check(
  'order page data by lookup token',
  view.status === 200 && view.data.lines.every((l) => l.status === 'paid'),
  view.data,
);
check('invoice available after payment', view.data.can.invoice === true);
const lookup = await web('POST', '/orders/lookup', { number, email });
check('guest lookup by number + email', lookup.status === 200);
const wrong = await web('POST', '/orders/lookup', { number, email: 'nobody@example.com' });
check('wrong email gives 404 (no enumeration)', wrong.status === 404);
const orderPage = await fetch(`${WEB}/zamowienie/${number}?t=${lookupToken}`);
check('order page renders', orderPage.status === 200);

const orders = await admin('GET', `/orders?q=${number}&limit=5&offset=0`);
check('admin finds the order', orders.data.items.length === 1);
const orderId = orders.data.items[0].id;
let detailA = await admin('GET', `/orders/${orderId}`);
const line = detailA.data.lines[0];
for (const to of ['in_production', 'quality_check', 'packing', 'ready_to_ship']) {
  const r = await admin('POST', `/order-lines/${line.id}/transition`, { to });
  check(`line -> ${to}`, r.status === 204, r.data);
}
const illegal = await admin('POST', `/order-lines/${line.id}/transition`, { to: 'paid' });
check('illegal transition rejected', illegal.status >= 400);
const ship = await admin('POST', `/orders/${orderId}/shipments`, {
  weightGrams: 240,
  packaging: 'paper:120, plastic:6',
});
check('shipment label created', ship.status === 201 || ship.status === 200, ship.data);
detailA = await admin('GET', `/orders/${orderId}`);
const shipment = detailA.data.shipmentsDetail[0];
check('ship', (await admin('POST', `/shipments/${shipment.id}/ship`)).status === 204);
check('deliver', (await admin('POST', `/shipments/${shipment.id}/deliver`)).status === 204);

view = await web('GET', `/orders/${number}?t=${lookupToken}`);
check(
  'delivered line can be withdrawn',
  view.data.lines[0].status === 'delivered' && view.data.lines[0].canWithdraw,
);
const wd = await web(
  'POST',
  `/orders/${number}/withdrawals?t=${lookupToken}`,
  { lineIds: [view.data.lines[0].id], name: 'Jan Testowy', email },
  { 'idempotency-key': crypto.randomUUID() },
);
check('withdrawal submitted', wd.status === 201, wd.data);

const wds = await admin('GET', '/withdrawals');
const w = wds.data.find((x) => x.number === number);
check('admin sees the withdrawal', Boolean(w));
check('goods received', (await admin('POST', `/withdrawals/${w.id}/received`)).status === 204);
detailA = await admin('GET', `/orders/${orderId}`);
const refund = await admin('POST', `/orders/${orderId}/refunds`, {
  amountMinor: detailA.data.refundableMinor,
  reason: 'odstąpienie od umowy (e2e)',
});
check('refund issued', refund.status === 201 || refund.status === 200, refund.data);

const ticket = await web('POST', '/support/tickets', {
  email,
  topic: 'order',
  subject: 'Pytanie o zamówienie',
  message: 'Test end-to-end formularza kontaktowego.',
  orderNumber: number,
});
check('contact form creates a ticket', ticket.status === 201 || ticket.status === 200, ticket.data);

const month = new Date().toISOString().slice(0, 7);
const fin = await admin('GET', `/finance/${month}`);
check(
  'finance report includes the paid order',
  fin.data.orders.some((o) => o.number === number),
);

// Every customer-facing event must reach the inbox (regression: worker pool deadlock).
const MAILPIT = process.env.MAILPIT ?? 'http://localhost:58025';
const expected = 7; // placed, paid, shipped, delivered, withdrawal, refund, ticket
let mails = [];
const started = Date.now();
while (Date.now() - started < 30_000) {
  const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  mails = (await r.json()).messages ?? [];
  if (mails.length >= expected) break;
  await new Promise((r) => setTimeout(r, 500));
}
check(
  `worker delivered ${expected} e-mails to Mailpit (got ${mails.length})`,
  mails.length >= expected,
  mails.map((m) => m.Subject),
);

// ---------------------------------------------------------------- launch completion (ADR-0026)
const adminRaw = async (method, path, body, type) => {
  const res = await fetch(`${API}/v1/admin${path}`, {
    method,
    headers: { accept: 'application/json', ...(type ? { 'content-type': type } : {}) },
    body,
  });
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* csv */
  }
  return { status: res.status, data };
};
const mailSearch = async (query) => {
  const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`);
  return (await r.json()).messages ?? [];
};

const alert = await web('POST', '/stock-alerts', {
  email,
  productId: product.id,
  kind: 'back_in_stock',
  locale: 'pl',
});
check(
  'stock alert sign-up returns a waitlist position',
  alert.status === 201 && alert.data.position >= 1,
  alert.data,
);

// Magic link sign-in: the token is read from the e-mail in Mailpit.
check(
  'magic link requested',
  (await web('POST', '/auth/magic-link', { email, locale: 'pl' })).status === 204,
);
let token = null;
for (let i = 0; i < 60 && !token; i += 1) {
  const [msg] = await mailSearch(`to:"${email}" subject:"Zaloguj"`);
  if (msg) {
    const body = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
    token = /token=([A-Za-z0-9_-]{32,64})/.exec(body.Text ?? '')?.[1] ?? null;
  }
  if (!token) await new Promise((r) => setTimeout(r, 500));
}
check('magic link e-mail delivered', Boolean(token));
const signIn = await web(
  'POST',
  '/auth/magic-link/verify',
  { token },
  { 'user-agent': `e2e-device/${Date.now()}` },
);
check('signed in (session cookie)', signIn.status === 200 && jar.has('sid'), signIn.data);
const account = await web('GET', '/account');
check(
  'account lists the guest order',
  account.data.orders?.some((o) => o.number === number),
  account.data,
);

check('wishlist add', (await web('PUT', `/account/wishlist/${product.id}`)).status === 204);
const ids = await web('GET', '/account/wishlist/ids');
check('wishlist contains the product', ids.data.ids.includes(product.id), ids.data);
const addr = await web('POST', '/account/addresses', {
  label: 'Dom',
  isDefault: true,
  address: {
    name: 'Jan Testowy',
    line1: 'ul. Testowa 1',
    city: 'Warszawa',
    postalCode: '00-001',
    countryCode: 'PL',
  },
  company: { company: 'Test Sp. z o.o.', nip: '5260250274' },
});
check('saved address with company NIP', addr.status === 201, addr.data);
const badAddr = await web('POST', '/account/addresses', {
  label: 'Zly',
  address: {
    name: 'Jan',
    line1: 'ul. Testowa 1',
    city: 'Warszawa',
    postalCode: '00001',
    countryCode: 'PL',
  },
});
check('invalid postal code rejected', badAddr.status === 400, badAddr.data);
check(
  'profile + marketing consent saved',
  (await web('PUT', '/account/profile', { name: 'Jan Testowy', marketingConsent: true })).status ===
    204,
);
const exported = await web('GET', '/account/export');
check(
  'GDPR export contains orders and addresses',
  exported.status === 200 &&
    exported.data.orders.length >= 1 &&
    exported.data.addresses.length === 1,
);
const pk = await web('POST', '/account/passkeys/options');
check(
  'passkey registration options issued',
  pk.status === 200 && Boolean(pk.data.options.challenge && pk.data.challengeId),
  pk.data,
);
const pkLogin = await web('POST', '/auth/passkey/options');
check(
  'passkey sign-in options issued for this host',
  pkLogin.status === 200 && pkLogin.data.options.rpId === 'localhost',
  pkLogin.data,
);

const re = await web('POST', `/orders/${number}/reorder`);
check(
  'reorder puts items back in the cart',
  re.status === 200 && re.data.added + re.data.skipped.length >= 1,
  re.data,
);

// Admin: production, reconciliation, CSV, schedules.
check('admin attention counters', (await admin('GET', '/attention')).status === 200);
const resins = await admin('GET', '/resins');
const printers = await admin('GET', '/printers');
check('production catalogs seeded', resins.data.length > 0 && printers.data.length > 0);
const resin = resins.data[0];
const job = await admin('POST', '/print-jobs', {
  lineIds: [line.id],
  printerId: printers.data[0].id,
  resinId: resin.id,
  resinMl: 25,
});
check('print job created', job.status === 201, job.data);
const illegalJob = await admin('POST', `/print-jobs/${job.data.id}/move`, { to: 'qa_passed' });
check('illegal print job transition rejected', illegalJob.status === 422);
for (const to of ['printing', 'washed', 'cured', 'qa_passed']) {
  const r = await admin('POST', `/print-jobs/${job.data.id}/move`, { to });
  check(`print job -> ${to}`, r.status === 204, r.data);
}
const resinAfter = (await admin('GET', '/resins')).data.find((r) => r.id === resin.id);
check(
  'resin stock decremented by the plate',
  resinAfter.stockMl === Math.max(0, resin.stockMl - 25),
  resinAfter,
);

const detailR = await admin('GET', `/orders/${orderId}`);
const paidMinor = detailR.data.payments.reduce((a, p) => a + p.amountMinor, 0);
const refundedMinor = detailR.data.refunds.reduce((a, r) => a + r.amountMinor, 0);
const csv = [
  'order_number,type,gross,fee',
  `${number},charge,${(paidMinor / 100).toFixed(2)},1.20`,
  `${number},refund,-${(refundedMinor / 100).toFixed(2)},0`,
  `${number},charge,1.00,0`,
].join('\n');
const payout = await adminRaw(
  'POST',
  `/payouts?provider=simulator&reference=e2e-${Date.now()}&paidOn=${new Date().toISOString().slice(0, 10)}&feeMinor=0`,
  csv,
  'text/csv; charset=utf-8',
);
check(
  'payout imported (2 matched, 1 mismatch)',
  payout.status === 201 && payout.data.matched === 2 && payout.data.mismatches.length === 1,
  payout.data,
);
const tasks = await admin('GET', '/tasks?status=open');
check(
  'mismatch became an admin task',
  tasks.data.some((t) => t.kind === 'reconciliation' && t.title.includes(number)),
);

const exportCsv = await adminRaw('GET', '/products.csv');
check(
  'product CSV export',
  exportCsv.status === 200 && String(exportCsv.data).includes('sku,product_slug'),
);
const dry = await adminRaw('POST', '/products/import?dryRun=1', String(exportCsv.data), 'text/csv');
check(
  'CSV re-import dry run has no errors',
  dry.status === 200 && dry.data.errors.length === 0 && dry.data.dryRun === true,
  dry.data,
);
check('schedules overview', (await admin('GET', '/schedules')).status === 200);
check('stock valuation', (await admin('GET', '/stock-valuation')).status === 200);
check(
  'stripe webhook refuses unsigned calls',
  (await call(API, 'POST', '/v1/webhooks/stripe', { id: 'evt_x' })).status >= 400,
);

// New device sign-in sends a login alert (worker consumer identity.signed_in).
let alertMail = false;
for (let i = 0; i < 40 && !alertMail; i += 1) {
  alertMail = (await mailSearch(`to:"${email}" subject:"Nowe logowanie"`)).length > 0;
  if (!alertMail) await new Promise((r) => setTimeout(r, 500));
}
check('login alert e-mail for the new device', alertMail);
check(
  'account deletion',
  (await web('POST', '/account/delete', { confirm: 'DELETE' })).status === 204,
);
check('session gone after deletion', (await web('GET', '/account')).data.customer === null);
const stillThere = await web('GET', `/orders/${number}?t=${lookupToken}`);
check('order kept for accounting after account deletion', stillThere.status === 200);

console.log(`\nAll ${step} steps passed for order ${number}.`);
