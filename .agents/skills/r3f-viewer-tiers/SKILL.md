---
name: r3f-viewer-tiers
description: 'The React Three Fiber product stage: device tiers, render budget and AR. Use when editing packages/three, the product viewer, 3D effects, or when a page with a model is slow.'
---

# r3f-viewer-tiers

- Poster first (it is the LCP element). Desktop loads the 3D chunk when idle; phones and Save-Data
  users tap a button (`apps/web/src/components/product-viewer.tsx`).
- `packages/three/src/model-viewer.tsx` picks `lowSrc` on phones and in SD, `src` on desktop HD.
- **Never re-render the canvas tree in a loop.** Callbacks passed into the canvas must be stable
  (`useCallback`), and an effect that calls a parent setter must not depend on an inline function.
  This caused the frozen product page fixed in ADR-0031.
- Render budget: `frameloop="demand"`; the 30 fps ticker runs only while something moves, and never
  off-screen. Put motion in shaders (`packages/three/src/stage/effects.tsx`): no per-frame allocation, no React state
  inside `useFrame`. When frames drop, lower the pixel ratio first, then remove effects.
- Dispose what you create; `retainModel()` clears the GLB cache when the last viewer unmounts.
- The package must not import `@3dmini/contracts`; its types are in `packages/three/src/stage/atmosphere.ts`.
- AR: `ArButtons` in `apps/web/src/components/product-extras.tsx` (Quick Look, Scene Viewer).
- Verify: `pnpm --filter @3dmini/three test`, the "3D stage" test in `e2e/storefront.spec.ts`, and a
  check on a real GPU: headless browsers render on the CPU and cannot prove GPU performance.
