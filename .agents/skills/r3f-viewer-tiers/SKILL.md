---
name: r3f-viewer-tiers
description: 3D viewer tiers, AR, iPhone-safe rendering.
---

# r3f-viewer-tiers

- Poster first (LCP), viewer chunk loads on click (`apps/web/src/components/product-viewer.tsx`).
- AR: `ArButtons` in `product-extras.tsx` - Quick Look (USDZ, rel="ar") and Scene Viewer intent
  (GLB, `resizable=false` = true size). WebXR stays behind a flag.
- Keep DPR clamps, one canvas, dispose on unmount; see MASTER_PROMPT <three_d_experience>.
