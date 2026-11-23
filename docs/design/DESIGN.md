# DESIGN

Design system for the storefront and admin. Built from the references in
`docs/design/references/` (inspiration only - no logos, brand assets or proprietary fonts are
copied). Tokens live in `packages/ui/src/styles/tokens.css` (Tailwind v4 `@theme`); category
themes override a whitelisted subset at runtime (ADR-0014).

**The miniatures are the hero.** Photography/renders sit on a background of the same tone,
type is large and quiet, one high-intent accent is reserved for the primary CTA.

## What the references teach

| Reference | Take | Leave |
| --- | --- | --- |
| hardgraft (product grid) | Product shot on a tonal grey tile matching the page; tiny "BRAND NEW" small-caps label; centered name + price under the tile; huge whitespace | Italic logotype |
| Styleco (PDP + grid) | Light grey rounded image tile, black pill "Buy" CTA, chip selectors (size -> our scale 28/32/54/75 mm), thumbnail strip, wishlist heart on tile | Orange price colour on white (contrast fails) |
| ElevenLabs (landing) | Black pill CTAs, generous left-aligned hero, check-list of benefits, top announcement bar for promos | Gradient text (contrast and legibility) |
| Ecstasy (landing) | Heavy condensed uppercase display headline, floating product card with price, dark "featured categories" band | Busy decorative doodles |
| Gamehaven (app, dark) | Dark navy surfaces, single saturated violet accent, pill filter chips, "Pre-order now" badges, offer countdown bar | Photographic game art as background noise |
| Gearnix (template) | Coloured category tiles, dark promo cards with CTA inside the card | Red-pink gradient CTAs |
| Drewl (dashboard) | Admin: light sidebar layout, card charts with filter pills, dense data table with checkboxes | - |

## Two directions (owner picks one as the default; the other becomes a category theme)

### Direction A - "Atelier" (light editorial) - **recommended default**
- Page `bg` warm grey `#EEEDEA`, `surface` `#F7F6F3`, product tile `#E4E2DD`, `ink` `#141414`,
  `ink-muted` `#5C5A55`, `line` `#D6D3CD`.
- Primary CTA: black pill (`accent` `#141414`, `accent-ink` `#FFFFFF`). Highlight (badges, sale
  price, focus) uses ember `#A9360A` (5.57:1 on `bg`, 5.04:1 on the product tile).
- Feels like a gallery/atelier: fits painted collector pieces and the "How it's made" story.

### Direction B - "Forge" (dark drop)
- `bg` `#0D0F1A`, `surface` `#161A2B`, `ink` `#F2F1F7`, `ink-muted` `#A3A6BD`, `line` `#2A2F47`,
  `accent` `#7C3AED` with `accent-ink` `#FFFFFF` (5.70:1), `accent-soft` `#A78BFA` for accents on
  `bg` (7.01:1); countdown bar, pre-order badges, pill chips.
- Used for limited drops and dark-faction categories. Seeded as the `limited-drops` category
  theme so both directions are visible in the demo store.

Contrast of every pair above is checked by `packages/ui` tests (WCAG 2.2 AA: 4.5:1 text, 3:1
UI); category themes are validated the same way in admin.

## Typography (free OFL fonts, self-hosted, latin-ext for Polish)
| Role | Font | Notes |
| --- | --- | --- |
| Display (headlines, hero) | **Fraunces** (variable, OFL) | Editorial serif with optical sizes; `opsz` high for hero. In Direction B: **Big Shoulders** (OFL; formerly "Big Shoulders Display"), uppercase condensed, echoing the Ecstasy/Gamehaven headlines |
| UI + prices | **Manrope** (variable, OFL) | Geometric sans, clear numerals |
| Data (dimensions, scale, SKU) | **JetBrains Mono** (OFL) | `font-variant-numeric: tabular-nums` |

Polish glyphs (ą ć ę ł ń ó ś ź ż) verified by a test page `/_design` in the storefront.
`font-display: swap`; preload only the UI font.

### Type scale (rem, 1 rem = 16 px, ratio ~1.25)
`xs 0.75` - `sm 0.875` - `base 1` - `lg 1.125` - `xl 1.25` - `2xl 1.5` - `3xl 1.875` -
`4xl 2.375` - `5xl 3` - `6xl 3.75` - `display clamp(2.75rem, 6vw, 5.5rem)`.
Labels: `xs`, uppercase, letter-spacing 0.08em (the "BRAND NEW" small caps).

## Space, grid, radius, elevation
- Spacing on a 4 px base: 1, 2, 3, 4, 6, 8, 12, 16, 24 (x4 px).
- Grid: 4 columns mobile (16 px gutter, 16 px side margin), 8 tablet, 12 desktop (24 px gutter),
  max content width 1440 px. Product grid: 2 / 3 / 4 columns.
- Radius: `sm 6px` (inputs), `md 12px` (cards), `lg 20px` (product tiles), `pill 999px` (CTAs,
  chips).
- Elevation: none by default (flat tonal tiles); `shadow-pop` only for floating cart and menus.

## Imagery
- Product image tile: square 1:1 (grid) and 4:5 (PDP), background equals tile token, product
  centred with 8% padding, soft contact shadow baked into the photo.
- Placeholders (seeds): neutral tile with slot label and size (`PDP 1600x2000`), marked
  `is_placeholder`.
- 3D poster uses the same framing as the photo so the LCP image and the viewer line up.

## Motion
- 150 ms (hover, press), 250 ms (drawers), `cubic-bezier(0.2, 0, 0, 1)`. Respect
  `prefers-reduced-motion`: no auto-rotate, no parallax, instant drawers.
- Skeletons, not spinners.

## Components (Radix UI primitives + Tailwind)
Button (primary pill, secondary outline, ghost), Chip/ToggleGroup (scale, finish), Badge
(new, limited, pre-order, placeholder), PriceTag (current, compare-at, Omnibus lowest price
note), ProductCard, Dialog/Drawer (mini cart), DropdownMenu (country selector), Tabs, Accordion
(FAQ), Toast, Tooltip, Countdown, DataTable (admin), Sidebar (admin).

## Admin
Direction "Drewl": light `#F7F7F8` background, white cards with `line` borders, black primary
button, sidebar 248 px, 14 px base text, tabular numbers in tables.
