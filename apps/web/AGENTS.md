# apps/web (storefront)

Next.js 16 App Router, RSC first. Read `node_modules/next/dist/docs` before using an API.

- `src/proxy.ts` sets the per-request CSP nonce, then runs next-intl routing. Pages are dynamic
  (nonce + market cookie). Inline `<style>` must carry the nonce (`headers().get('x-nonce')`).
- Locale comes from `next/root-params` (`src/i18n/request.ts`); localized paths in
  `src/i18n/routing.ts` (`/kategoria`, `/produkt` for pl; `/en/category`, `/en/product`).
- Data: `src/lib/api.ts` (server-only, Zod-validated). Never compute prices in the client.
- `/api/*` is a runtime proxy to the api (`src/app/api/[...path]/route.ts`); admin paths are
  blocked there.
- Category themes: render with `themeCss()` from `@3dmini/ui` (validated hex only).
