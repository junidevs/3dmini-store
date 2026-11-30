# DESIGN

Design system for the storefront and admin. Informed by public
references named below (inspiration only: no logos, brand assets, images or proprietary fonts
are copied, and the reference images are not part of this repository). Tokens live in `packages/ui/src/styles/tokens.css` (Tailwind v4 `@theme`); category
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

## Directions (owner decision 2026-11-23, ADR-0024)

### Direction A - "Atelier" - **default**, in the ElevenLabs style, light and dark mode
The owner chose A and asked to follow ElevenLabs (light and dark). That means: near-white or
true-black pages, black/white pill CTAs, large headlines in a quiet sans at regular weight with
tight tracking, thin 1 px borders on white cards, generous whitespace, muted grey secondary text.
Gradient text from ElevenLabs is **not** used (contrast). Product photos still sit on a tonal
tile so the miniature stays the hero.

| Token | Light | Dark | Notes |
| --- | --- | --- | --- |
| `bg` | `#FAFAF9` | `#0A0A0A` | page |
| `surface` | `#FFFFFF` | `#141414` | cards, sidebar |
| `tile` | `#F1F0EE` | `#1C1C1C` | product image tile |
| `ink` | `#0A0A0A` | `#FAFAFA` | 18.96:1 / 18.97:1 |
| `ink-muted` | `#5F5E5A` | `#A3A3A3` | 6.21:1 on bg / 7.85:1 on bg, >= 5.7:1 on tiles |
| `line` | `#E7E5E4` | `#262626` | decorative borders |
| `accent` / `accent-ink` | `#0A0A0A` / `#FFFFFF` | `#FAFAFA` / `#0A0A0A` | primary pill CTA |
| `highlight` / `highlight-ink` | `#A9360A` / `#FFFFFF` | `#FB923C` / `#0A0A0A` | sale price, badges, focus; 6.25:1 / 8.75:1 |

Mode: follows `prefers-color-scheme`; the header toggle (system -> light -> dark) stores the
choice in the `mode` cookie and the server renders `<html data-mode>` (no flash). Both modes
are checked in `packages/contracts/src/theme.test.ts`.

### Direction B - "Forge" (dark drop) - category theme
- `bg` `#0D0F1A`, `surface` `#161A2B`, `ink` `#F2F1F7`, `ink-muted` `#A3A6BD`, `line` `#2A2F47`,
  `accent` `#7C3AED` with `accent-ink` `#FFFFFF` (5.70:1), `highlight` `#A78BFA` on `bg` (7.01:1);
  countdown bar, pre-order badges, pill chips. Same in light and dark mode.
- Used for limited drops and dark-faction categories (seeded as the `limited-drops` theme).

Contrast of every pair above is checked by tests (WCAG 2.2 AA: 4.5:1 text, 3:1 UI); category
themes are validated the same way in admin.

## Typography (free OFL fonts, served from our origin, latin-ext for Polish)
| Role | Font | Notes |
| --- | --- | --- |
| Display + UI + prices | **Geist** (variable, OFL) | ElevenLabs-like quiet grotesque; headlines regular/medium weight, tracking -0.035em |
| Data (dimensions, scale, SKU) | **Geist Mono** (OFL) | `font-variant-numeric: tabular-nums` |
| Forge display (drops) | **Big Shoulders** (OFL; formerly "Big Shoulders Display") | condensed, Gamehaven/Ecstasy energy |

Polish glyphs (ą ć ę ł ń ó ś ź ż) are in the latin-ext subsets of all three fonts.
`font-display: swap`; only Geist is preloaded.

### Type scale (rem, 1 rem = 16 px, ratio ~1.25)
`xs 0.75` - `sm 0.875` - `base 1` - `lg 1.125` - `xl 1.25` - `2xl 1.5` - `3xl 1.875` -
`4xl 2.375` - `5xl 3` - `6xl 3.75` - `display clamp(2.75rem, 6vw, 5.25rem)`.
Labels: `xs`, uppercase, letter-spacing 0.08em (the "BRAND NEW" small caps).

## Space, grid, radius, elevation
- Spacing on a 4 px base: 1, 2, 3, 4, 6, 8, 12, 16, 24 (x4 px).
- Grid: 4 columns mobile (16 px gutter, 16 px side margin), 8 tablet, 12 desktop (24 px gutter),
  max content width 1440 px. Product grid: 2 / 3 / 4 columns.
- Radius: `sm 8px` (inputs), `md 16px` (cards), `lg 24px` (product tiles, ElevenLabs-like
  rounded cards), `pill 999px` (CTAs, chips).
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
Direction "Drewl" layout (sidebar 248 px, cards, dense tables, 14 px base text) with the same
Atelier light/dark tokens and mode toggle as the storefront.
