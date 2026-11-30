import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

const ADMIN = process.env.ADMIN ?? 'http://localhost:3001';

/** WCAG 2.2 AA: no serious or critical axe violations on the page as rendered. */
async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const blocking = result.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(
    blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

async function acceptCookies(page: Page) {
  const accept = page.getByRole('region', { name: 'Cookies' }).getByRole('button').last();
  if (await accept.isVisible().catch(() => false)) await accept.click();
}

test('home, category and product pages render and are accessible @mobile', async ({ page }) => {
  await page.goto('/');
  await acceptCookies(page);
  await expect(page.locator('main')).toBeVisible();
  await expectAccessible(page);
  const product = page.locator('a[href^="/produkt/"]').first();
  await product.click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectAccessible(page);
  // ADR-0029: the price and the tax note appear exactly once; reviews explain verification.
  await expect(page.getByTestId('product-price')).toHaveCount(1);
  await expect(page.getByText(/zawiera VAT|zawierają VAT|zwolniony z VAT/)).toHaveCount(1);
  await expect(page.locator('#opinie')).toContainText('kupiły tę figurkę');
});

test('guest purchase: cart -> checkout -> simulator payment -> order page', async ({ page }) => {
  await page.goto('/');
  await acceptCookies(page);
  // First in-stock product with an enabled add-to-cart button.
  const links = await page
    .locator('a[href^="/produkt/"]')
    .evaluateAll((as) => [
      ...new Set(as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? '')),
    ]);
  let added = false;
  for (const href of links) {
    await page.goto(href);
    const add = page.getByRole('button', { name: /dodaj do koszyka/i });
    if ((await add.count()) && (await add.isEnabled())) {
      // Wait for the api answer: out-of-stock (409) means try the next product.
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/cart/lines') && r.request().method() === 'POST',
        ),
        add.click(),
      ]);
      if (response.ok()) {
        added = true;
        break;
      }
    }
  }
  expect(added).toBe(true);
  await page.goto('/kasa');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('E-mail').fill(`pw+${Date.now()}@example.com`);
  await page
    .getByLabel(/imię i nazwisko/i)
    .first()
    .fill('Jan Playwright');
  await page.getByLabel(/ulica/i).first().fill('ul. Testowa 1');
  await page
    .getByLabel(/kod pocztowy/i)
    .first()
    .fill('00-001');
  await page
    .getByLabel(/miasto/i)
    .first()
    .fill('Warszawa');
  const courier = page.getByRole('radio', { name: /kurier/i }).first();
  if (await courier.count()) await courier.check();
  await page.getByRole('checkbox', { name: /regulamin/i }).check();
  await page.getByRole('button', { name: /zamawiam/i }).click();
  await page.waitForURL(/\/platnosc\//);
  await expectAccessible(page);
  await page
    .getByRole('button', { name: /zapłać|sukces|powodzenie/i })
    .first()
    .click();
  await page.waitForURL(/\/zamowienie\//);
  await expect(page.getByText(/3DM-\d{4}-\d+/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /odstąp od umowy tutaj/i })).toBeVisible();
  await expectAccessible(page);
});

test('help, account sign-in and legal pages are accessible', async ({ page }) => {
  for (const path of ['/pomoc', '/konto', '/zamowienie', '/info/accessibility']) {
    await page.goto(path);
    await acceptCookies(page);
    await expect(page.locator('main')).toBeVisible();
    await expectAccessible(page);
  }
});

test('admin dashboard and new back-office pages render', async ({ page }) => {
  for (const path of [
    '/',
    '/tasks',
    '/trends',
    '/production/print',
    '/production/catalog',
    '/packaging',
    '/reconciliation',
    '/cost-dashboard',
    '/schedules',
    '/stock-alerts',
    '/products/import',
  ]) {
    const res = await page.goto(`${ADMIN}${path}`);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await expectAccessible(page);
});

test('admin navigation on a phone: drawer opens and closes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ADMIN}/`);
  const drawer = page.locator('#admin-nav');
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Otwórz menu' }).click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Otwórz menu' }).click();
  await page.getByRole('link', { name: 'Trendy' }).click();
  await page.waitForURL(/\/trends/);
  await expect(drawer).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expectAccessible(page);
});

// ADR-0031 performance budget of the 3D stage: an idle product page must not keep the main
// thread busy (the render-loop regression of 2026-11-25 pegged it at 100 %), and orbiting must
// not leak event listeners. JS time comes from Chrome DevTools Protocol metrics; listeners are
// counted exactly by wrapping add/removeEventListener (CDP's count includes detached nodes
// awaiting GC and is too noisy to assert on).
test('3D stage stays idle and leak-free while orbiting', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP metrics are Chromium-only');
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    // CI renders WebGL on the CPU (SwiftShader): use the SD tier, i.e. the light model variant.
    sessionStorage.setItem('3dmini-viewer-tier', '2');
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    const w = window as unknown as { __listeners: number };
    w.__listeners = 0;
    EventTarget.prototype.addEventListener = function (...args) {
      w.__listeners += 1;
      add.apply(this, args);
    };
    EventTarget.prototype.removeEventListener = function (...args) {
      w.__listeners -= 1;
      remove.apply(this, args);
    };
  });
  const glbs: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('.glb')) glbs.push(r.url());
  });
  // A seeded product (packages/db/src/seed.ts): it exists in every environment, CI included.
  const response = await page.goto('/produkt/smok-skalny');
  expect(response?.status(), 'the seeded product page').toBe(200);
  await acceptCookies(page);
  const canvas = page.locator('figure canvas');
  // No WebGL or no model is a failure, never a skip: a skipped budget test looks like a pass.
  await expect(canvas, 'the 3D stage starts by itself on desktop').toBeVisible({ timeout: 30_000 });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => {
    const { metrics: list } = await cdp.send('Performance.getMetrics');
    const script = list.find((x) => x.name === 'ScriptDuration')?.value ?? 0;
    const listeners = await page.evaluate(
      () => (window as unknown as { __listeners: number }).__listeners,
    );
    return { script, listeners };
  };
  await page.waitForTimeout(4000); // model in, framing done, degrade ladder settled
  // Only optimised variants are public (worker output under products/, never private/).
  expect(glbs.length, 'a model was downloaded').toBeGreaterThan(0);
  await expect(canvas, 'the stage did not fall back to the poster').toBeVisible();
  for (const url of glbs) expect(url).not.toContain('/private/');
  const before = await metrics();
  await page.waitForTimeout(4000);
  const idle = await metrics();
  expect(idle.script - before.script, 'JS time in 4 s of idle').toBeLessThan(1);

  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const orbit = async () => {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 0; i < 12; i++) await page.mouse.move(cx + Math.sin(i / 2) * 200, cy);
    await page.mouse.up();
  };
  // Warm-up: Playwright installs its own global input listeners on the first mouse action.
  await orbit();
  await page.waitForTimeout(1000);
  const warm = await metrics();
  for (let round = 0; round < 3; round++) await orbit();
  await page.waitForTimeout(1500);
  const after = await metrics();
  expect(after.listeners - warm.listeners, 'listeners added by orbiting').toBeLessThanOrEqual(0);
  await page.waitForTimeout(4000);
  const settled = await metrics();
  expect(settled.script - after.script, 'JS time in 4 s after orbiting').toBeLessThan(1);
});
