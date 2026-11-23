---
name: testing-strategy
description: Test layers and how to run them.
---

# testing-strategy

- Unit: `pnpm verify:quick` (lint + typecheck + vitest).
- Integration (Testcontainers): `pnpm test:integration`.
- Stack: `docker compose up --build`, `bash scripts/smoke.sh`, `node scripts/e2e-flow.mjs` (67 steps),
  `pnpm test:e2e` (Playwright + axe), Lighthouse CI (`lighthouserc.json`), `bash scripts/restore-drill.sh`,
  `node scripts/cost-drill.mjs`, `k6 run load/k6-drop.js` (staging).
- Add invariant tests first for every slice (MASTER_PROMPT <phases>).
