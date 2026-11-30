---
name: sdui-blocks-themes
description: 'Server-driven page blocks and category themes. Use when adding a page block, editing the page builder or changing theme tokens.'
---

# sdui-blocks-themes

- Blocks: discriminated union in `packages/contracts/src/blocks`, renderers in `packages/blocks`.
- Pages: drafts, publish, version history (`/v1/admin/pages`). Legal pages are `legal:<slug>`.
- Themes: tokens validated (hex/OKLCH only), AA contrast enforced before saving.
