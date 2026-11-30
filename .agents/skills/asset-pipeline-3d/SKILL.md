---
name: asset-pipeline-3d
description: 'Upload, optimisation and storage of 3D models (GLB). Use when changing model uploads, the worker optimiser, triangle or texture budgets, or media storage keys.'
---

# asset-pipeline-3d

- Upload (`apps/api/src/modules/admin/admin-media.service.ts`): checks the GLB header, stores the
  source under `private/models/` and publishes `media.model_uploaded` in the same transaction.
  The asset stays `processing`; only `ready` media are public.
- Optimiser (`apps/worker/src/assets/`): `assets.service.ts` consumes the event,
  `model-optimiser.ts` runs `optimise.thread.ts` in a worker thread with a heap cap and a timeout.
  The thread file may import packages only, never relative modules (Node runs it as `.ts` in tests).
- Budgets are `MODEL_BUDGET` in `model-optimiser.ts`: high 300k triangles / 2K textures, low 60k /
  1K, source limit 8M. Change a budget there, then re-queue the event; never edit output files.
- Throw `ModelRejectedError` for a file that can never work (status `failed`, no retry); any other
  error is retried. New reasons need a Polish text in `modelErrorPl()` (`apps/admin/src/lib/format.ts`).
- Outputs get new keys on every run, because objects are served as immutable.
- Placeholder models for the demo seed: `packages/db/src/placeholder-model.ts`.
- Verify: `pnpm --filter @3dmini/worker test` and `pnpm --filter @3dmini/worker test:integration`.
