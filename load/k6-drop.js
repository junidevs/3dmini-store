// k6 drop load test (MASTER_PROMPT <testing_and_quality>, P0 hardening). Simulates a limited
// drop: many visitors open the product, add to cart and try to check out at the same moment.
// Invariants: no 5xx, p95 latency within budget, and the API never oversells (checked after the
// run with `SELECT on_hand, reserved FROM inventory_levels` - reserved <= on_hand, on_hand >= 0).
//
//   k6 run -e WEB=http://localhost:3000 -e SLUG=<limited-product-slug> load/k6-drop.js
//
// Run against a staging copy, never production. Rate limits (429) are expected and counted
// separately - they are the protection working, not a failure.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const WEB = __ENV.WEB || 'http://localhost:3000';
const SLUG = __ENV.SLUG || '';
const limited = new Counter('rate_limited');
const serverErrors = new Rate('server_errors');

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: 50 },
        { duration: '40s', target: 200 },
        { duration: '20s', target: 0 },
      ],
      exec: 'browse',
    },
    buyers: {
      executor: 'constant-arrival-rate',
      rate: 20,
      timeUnit: '1s',
      duration: '60s',
      preAllocatedVUs: 50,
      maxVUs: 200,
      startTime: '20s',
      exec: 'buy',
    },
  },
  thresholds: {
    server_errors: ['rate<0.001'],
    'http_req_duration{kind:api}': ['p(95)<300'],
    'http_req_duration{kind:page}': ['p(95)<800'],
  },
};

function record(res) {
  if (res.status === 429) limited.add(1);
  serverErrors.add(res.status >= 500);
}

export function browse() {
  const res = http.get(`${WEB}/${SLUG ? `produkt/${SLUG}` : ''}`, { tags: { kind: 'page' } });
  record(res);
  check(res, { 'page 200': (r) => r.status === 200 });
  sleep(1);
}

export function buy() {
  const jar = http.cookieJar();
  const list = http.get(`${WEB}/api/products?locale=pl&limit=50`, { tags: { kind: 'api' } });
  record(list);
  const items = list.status === 200 ? list.json('items') : [];
  const product = SLUG
    ? items.find((p) => p.slug === SLUG)
    : items.find((p) => p.availability === 'in_stock');
  if (!product) return;
  const detail = http.get(`${WEB}/api/products/${product.slug}?locale=pl`, {
    tags: { kind: 'api' },
  });
  record(detail);
  const variant =
    detail.status === 200 ? detail.json('variants').find((v) => v.available > 0) : null;
  if (!variant) return;
  const add = http.post(
    `${WEB}/api/cart/lines`,
    JSON.stringify({ variantId: variant.id, quantity: 1 }),
    {
      headers: { 'content-type': 'application/json' },
      tags: { kind: 'api' },
    },
  );
  record(add);
  check(add, { 'add 2xx/409/422/429': (r) => [200, 201, 409, 422, 429].includes(r.status) });
  const options = http.get(`${WEB}/api/checkout/options`, { tags: { kind: 'api' } });
  record(options);
  if (options.status !== 200) return;
  const courier = options.json('shipping').find((m) => !m.pickupPoint);
  const order = http.post(
    `${WEB}/api/checkout`,
    JSON.stringify({
      email: `k6+${__VU}-${__ITER}@example.com`,
      address: {
        name: 'K6 Test',
        line1: 'ul. Testowa 1',
        city: 'Warszawa',
        postalCode: '00-001',
        countryCode: 'PL',
      },
      shippingMethod: courier.id,
      paymentMethod: 'blik',
      consents: { terms: true, marketing: false },
      locale: 'pl',
    }),
    {
      headers: {
        'content-type': 'application/json',
        'idempotency-key': `${__VU}-${__ITER}-${Date.now()}`,
      },
      tags: { kind: 'api' },
    },
  );
  record(order);
  // 201 = reserved; 409 = sold out (correct under contention); 429 = rate limit.
  check(order, { 'checkout 201/409/422/429': (r) => [201, 409, 422, 429].includes(r.status) });
  jar.clear(WEB);
}
