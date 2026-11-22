# ADR-0014: Server-driven page blocks and category themes

- Status: Accepted (schema + renderer in Phase 2, builder UI in S1/S10)
- Date: 2026-11-23

## Decision
- Pages and category landings are ordered lists of typed blocks: a Zod discriminated union in
  `packages/contracts/src/blocks` (`hero`, `product-grid`, `3d-showcase`, `story`, `countdown`,
  `faq`, `gallery`, `craft-specs`). Stored as JSONB in `page_versions.blocks`, validated on write
  and on read. An unknown or invalid block is skipped with a logged warning and never breaks the
  page.
- `packages/blocks` holds the RSC renderer registry (`type -> component`).
- Drafts, signed preview links (1 h), scheduled publish and version history; publish triggers
  cache tag revalidation.
- Category themes: whitelisted tokens (`bg, surface, ink, ink-muted, line, accent, accent-ink`)
  stored as hex or OKLCH strings validated by regex. Saving is blocked below WCAG 2.2 AA contrast
  (4.5:1 text, 3:1 UI). Rendered on the server as CSS variables on `[data-theme="<slug>"]`.
  No raw CSS from admin input, ever.
