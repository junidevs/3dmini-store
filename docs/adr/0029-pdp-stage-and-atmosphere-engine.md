# ADR-0029: Product page stage and atmosphere engine

- Status: accepted
- Date: 2026-11-24
- Context: owner brief "next-generation PDP" (premium gallery UX, interactive 3D, living
  per-category atmosphere, no generic "AI look"); owner decisions on 2026-11-24

## Context

The product page showed the price twice (a "from" price in the header and the variant price in
the purchase block) and the VAT note twice; the purchase block always said "prices include VAT"
even for a VAT-exempt shop. The 3D viewer assumed well-behaved models, but models arrive by hand
or from Meshy AI with arbitrary units, pivots and PBR settings. The owner asked for a dominant
3D stage, a lighting studio, per-category atmosphere plus a per-product colour tint
("Spotify effect"), a subtle smouldering effect on category tags, series and ratings in the
header.

Owner decisions: the stage background follows the app colour mode (dark mode = dark stage);
continuous animation runs on desktop only; ratings come from verified-purchase reviews
(ADR-0030), never from placeholder numbers.

## Decisions

1. **Layout.** Asymmetric 62/38 grid: the stage is sticky on the left, the purchase column
   scrolls (quiet kicker line instead of badge soup, H1, series, rating link, category pill,
   one purchase block, one spec list, description). The purchase block is the **only** place a
   price appears; it shows the selected variant's price, the Omnibus lowest-30-days note when
   reduced and the market's tax note (VAT or art. 113 exemption). Reviews follow below the grid.
2. **Atmosphere as data** (`packages/contracts/src/atmosphere`). Four presets
   (`neutral-studio`, `medieval-fire`, `arcane-magic`, `dark-fantasy-mist`) define glow colours,
   glow strength per colour mode, the 3D light rig, the backdrop effect and the pill effect.
   Categories pick a preset (`categories.atmosphere_preset`), products may override preset,
   colour and strength (`products.atmosphere`). `resolveAtmosphere` is pure and runs on the API,
   so pages render the final colours server-side (CSS variables, no client theme provider, no
   flash).
3. **Product colour at upload time.** The API computes an accent colour from a 24x24 thumbnail
   of every uploaded image (`media_assets.dominant_color`), weighting pixels by OKLab chroma and
   centre distance so the painted miniature wins over a grey studio backdrop; neutral photos
   yield `null` (preset colours only). No client-side extraction library, no extra JS.
   Mixing happens in OKLab; tints are clamped to mid lightness and bounded chroma.
4. **Contrast is tested, not hoped for.** A unit test composites every preset glow, with a set
   of extreme tints at full strength, over the light and dark page backgrounds at the maximum
   glow opacity and asserts `ink` and `ink-muted` keep 4.5:1.
5. **Stage (`@3dmini/three`).** Models are normalised from their bounding box (unit height,
   wide models limited by footprint, centred, standing on y = 0) and framed from the bounding
   sphere for the canvas aspect; a procedural `RoomEnvironment` gives PBR metals light without
   downloading an HDR. Lighting Studio bar: category / studio / rim / torch / moon rigs,
   original / raw resin (matcap) / wireframe, turntable, focus mode (no backdrop effects),
   reset; arrow keys and +/- work on the focused stage. Draco is supported with the decoder
   self-hosted in `public/draco` (CSP has no CDNs; the admin gained `worker-src 'self' blob:`).
6. **Animation budget (deviation from `frameloop='demand'` everywhere).** The canvas stays on
   `frameloop="demand"`; while something animates it is invalidated at a capped 30 fps, and it
   is set to `never` when scrolled out of view. Continuous animation (backdrop particles, heat
   or mist shader, torch flicker) runs only on desktop-class devices: top tier, fine pointer,
   >= 1024 px, no reduced motion; `PerformanceMonitor` switches it off on sustained drops.
   Effects cost one draw call each: all particle motion is computed in the vertex shader from a
   single time uniform (no per-particle JavaScript, no buffer uploads), noise planes use
   4-octave value noise. Phones get the same mood from CSS only: a breathing radial glow
   (opacity-only keyframes, compositor) behind the poster/canvas.
7. **Elemental category pill ("Igni").** Pure CSS in `@3dmini/ui/atmosphere.css`: a drifting
   1 px conic heat edge (`@property` angle), a glow pulsing on irregular keyframes, three sparks
   rising only on hover/focus. Text stays ink on surface; reduced motion makes it static.
8. **Desktop auto-start.** On desktop-class devices with a decent connection the 3D chunk loads
   when the browser is idle after the poster (still the LCP element); phones and Save-Data
   users tap "View in 3D".

## Consequences

- New presets are data plus a contrast test run; no product needs custom code.
- Re-uploading an older poster fills its dominant colour (earlier uploads have none and fall
  back to the preset colours).
- The 3D chunk grew (environment, effects); it stays outside the route JS budget.
- Category theme tokens (ADR-0014) still apply; atmosphere only adds glow and stage lighting.
