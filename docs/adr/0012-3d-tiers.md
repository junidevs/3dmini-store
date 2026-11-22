# ADR-0012: 3D viewer tiers and asset pipeline

- Status: Accepted (implemented in slice S2)
- Date: 2026-11-23

## Decision
Progressive tiers as in MASTER_PROMPT `<three_d_experience>`: poster (always, LCP) -> 360
turntable (no WebGL) -> low LOD GLB -> high LOD GLB. three.js WebGL2 + React Three Fiber with
`frameloop="demand"`, DPR clamps, PerformanceMonitor downgrade, iOS crash guard through a
sessionStorage flag, `webglcontextlost` -> turntable. Decoders (meshopt, KTX2/Basis) are
self-hosted. The asset pipeline runs in GitHub Actions (gltf-transform, meshoptimizer, KTX2,
USDZ) and uploads to R2; delivery uses short-lived signed URLs. Source sculpts stay in a private
bucket.

## Consequences
The 3D chunk is outside the 170 kB route budget and loads on interaction or idle on capable
tiers. Phase 2 seeds ship posters only; the primitive GLB and turntable frames come with S2.
