---
description: 'Run every check and report'
---

Run in order and report each result verbatim: `pnpm format:check`, `pnpm verify:quick`,
`pnpm test:integration`, and with the stack up `bash scripts/smoke.sh`, `node scripts/e2e-flow.mjs`,
`pnpm test:e2e --project=chromium`, `node scripts/cost-drill.mjs`. Never claim success without output.
