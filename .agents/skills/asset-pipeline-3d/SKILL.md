---
name: asset-pipeline-3d
description: 3D asset pipeline: placeholder GLB, optimisation, budgets.
---

# asset-pipeline-3d

- Placeholder models: `packages/db/src/placeholder-model.ts` (gltf-transform).
- Uploads: admin media accepts GLB (header check) and stores via the StoragePort.
- Pipeline (decimate, LODs, meshopt, KTX2, USDZ, poster, turntable) runs in GitHub Actions when a
  source sculpt is uploaded; budgets: low LOD <= 400 kB, high LOD <= 3 MB mobile.
