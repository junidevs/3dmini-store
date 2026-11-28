# @3dmini/three

Product 3D stage for React 19 and React Three Fiber 9: the stage behind the 3dmini product page.

- **Device tiers**: poster only, manual 3D, low-DPR 3D or full quality, from WebGL 2, memory,
  CPU, network and a crash guard (ADR-0012). The visitor can switch SD / HD.
- **Any GLB**: models are normalised (unit height, centred, standing on the floor) and framed
  for the canvas; meshopt and Draco decoding (self-hosted decoder path).
- **Lighting studio**: five rigs (category mood, studio, rim, torch, moon), original / raw
  resin (matcap) / wireframe, turntable, focus mode, reset, keyboard control.
- **Render budget**: `frameloop="demand"`, a 30 fps ticker only while something moves, paused
  off-screen, a degrade ladder (pixel ratio, then backdrop effects), model cache released when
  no viewer uses it. Backdrop effects are GPU-only: one draw call each, motion in the shader.
- **Variants**: `src` (desktop) and `lowSrc` (phones / SD), as produced by the worker's
  optimisation pipeline (ADR-0031).

## Usage

```tsx
import { ModelViewer } from '@3dmini/three/viewer';

<ModelViewer
  src="/media/dragon-high.glb"
  lowSrc="/media/dragon-low.glb"
  posterUrl="/media/dragon.webp"
  posterAlt="Dragon miniature"
  scalesMm={[32, 54]}
  labels={{ show3d: 'View in 3D', loading: 'Loading...', error: 'Could not show the model', /* ... */ }}
  atmosphere={NEUTRAL_ATMOSPHERE /* or your own StageAtmosphere */}
/>;
```

Render it client-side only (for example `next/dynamic` with `ssr: false`) and keep the poster as
the LCP element. Serve the Draco decoder from `/draco/` (CSP-friendly, no CDN).

## Peer dependencies

`react`, `react-dom` 19, `three` (>= 0.180), `@react-three/fiber` 9, `@react-three/drei` 10.

## Status

Developed inside the 3dmini monorepo and not published yet (`"private": true`). Before a public
release: styling still uses Tailwind v4 utility classes and the shop's design tokens (consumers
need Tailwind with `@source` pointing at this package); a plain-CSS theme is planned.

## Licence

MIT, see [LICENSE](./LICENSE).
