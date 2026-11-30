---
name: design-system
description: 'Design tokens, typography, light and dark mode and accessibility rules. Use when building or changing any storefront or admin UI.'
---

# design-system

- Tokens in `packages/ui/src/styles/tokens.css` (bg, surface, ink, ink-muted, line, accent, ...).
- Geist + Geist Mono (latin-ext), pill buttons, thin borders, generous whitespace.
- Light and dark mode via `data-mode`; never hard-code colors in components.
- Check every new page with Playwright + axe (`pnpm test:e2e`).
