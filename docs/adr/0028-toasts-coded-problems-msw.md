# ADR-0028: Toast notifications, coded problem details and MSW mocks

- Status: accepted
- Date: 2026-11-23
- Context: owner review (no feedback after actions; English API texts; seed-only test data)

## Context

The owner asked for notifications (Sonner) after every mutation and query, good error and
success handling on every endpoint and action, and MSW so tests and local development can
simulate the real endpoints instead of relying only on the database seed. The same review found:
a 3D model compressed with meshopt did not render, the "new arrivals" block ignored its sort, and
a 12 MB product form crashed the admin with HTTP 500 (proxy body limit).

## Decisions

1. **Stable problem codes.** Every API error is RFC 9457 problem+json with a `code` from
   `PROBLEM_CODES` (`packages/contracts/src/problem.ts`): generic per status (`not_found`,
   `rate_limited`, ...) plus domain codes on customer-facing errors (`out_of_stock`,
   `coupon_invalid`, `order_not_cancellable`, ...) set with `ProblemException#withCode`.
   Clients translate the code; the English `detail` is for logs and the owner. 429 and 503
   carry `retryAfter` and a `Retry-After` header; errors are `cache-control: no-store`.
2. **Nothing escapes as 500 by accident.** The `ProblemFilter` maps Fastify errors (body limit
   413, bad JSON 400, 415) and PostgreSQL errors that left a repository (23505 duplicate 409,
   23503 referenced 409, 23514/23502 rule 422, 22P02 400, 40001/40P01 concurrent update 409,
   57014 timeout 503). 5xx details are replaced by a neutral text. Non-creating POSTs
   (`cart/lines`, `cart/coupon`, `orders/:n/pay`) answer 200 instead of 201. The storefront
   `/api/*` proxy and the admin api client turn refused/timed-out upstream calls into 502/504
   problems instead of throwing.
3. **Sonner toasts, one policy per app.** `@3dmini/ui` exports `Toaster`/`toast` styled with the
   design tokens. Sonner injects a `<style>` without a nonce at runtime, which the CSP blocks;
   a pnpm patch (`patches/sonner@2.0.8.patch`) disables the injection and the apps import
   `sonner/dist/styles.css` + `@3dmini/ui/toaster.css` instead.
   - Storefront: global TanStack `QueryCache`/`MutationCache` handlers toast every failure
     (translated by code, then status; retry hint for 429; field count for 400) and successes
     declared with `meta.success`; pages with their own error state opt out with
     `meta.errorToast: false`. Messages that must survive a full navigation (sign-in, order
     placed) use a one-shot sessionStorage flash. A route `error.tsx` covers server failures.
   - Admin: `ActionForm` toasts every Server Action result; redirect flags (`?created`,
     `?deleted`, `?warn`) become toasts and are stripped from the URL; uploads show a loading
     toast that resolves to success/error; a route `error.tsx` covers api outages.
   - Toasts sit top-centre in the shop (cart drawer on the right, consent banner at the
     bottom) and bottom-right in the admin; they stay clickable above Radix modals.
4. **Radix scroll-lock nonce.** `react-remove-scroll` (cart drawer, search) also injects a
   `<style>`; the request nonce is exposed as `__webpack_nonce__` for `get-nonce`. The nonce
   is already in the HTML; strict-dynamic keeps the policy unchanged.
5. **MSW mocks recorded from the real API** (`packages/mocks`, MSW 3). `pnpm mocks:record`
   captures catalog, pages, search, settings, checkout options and one cart/summary/order
   sample from a running local stack (the lookup token is replaced). Handlers validate queries
   and bodies with the same Zod contracts, price carts with the real `priceCart`, reproduce
   cookies, idempotent checkout, rate limits and problem codes, and switch failure scenarios
   (`slow`, `offline`, `server-error`, `rate-limited`, `maintenance`, `out-of-stock`) per
   request (`x-mock-scenario` header or `mock-scenario` cookie). A test validates every
   fixture against the contracts, so drift shows up after re-recording.
   - Component tests: `apps/web` runs Vitest + jsdom + Testing Library against the handlers.
   - API-less development: `pnpm dev:mock` (`API_MOCKING=1`) intercepts server-side fetches in
     `instrumentation.ts`; refused when `NODE_ENV`/`APP_ENV` is production and excluded from
     the bundle. The real api, seed and e2e scripts stay the source of truth for integration.
6. **Viewer fixes.** GLB files compressed with meshopt are decoded by the bundled three-stdlib
   decoder (`'wasm-unsafe-eval'` in the admin CSP, `blob:` in `connect-src` for embedded
   textures). Draco stays off (its decoder would load from a CDN). Product-grid blocks honour
   `sort` (`newest` for "Nowości"); the admin proxy body limit matches the Server Action limit.

## Consequences

- New customer-facing errors need a code and a pl/en text (`notify.test.ts` fails when a domain
  code has no translation).
- Re-run `pnpm mocks:record` after changing public DTOs; the fixture test catches drift.
- Admin pages stay mostly server-rendered; MSW covers the storefront client islands only.
