---
name: design-system
description: ElevenLabs-style minimal design: tokens, Geist, light/dark.
---

# design-system

- Tokens in `packages/ui/src/styles/tokens.css` (bg, surface, ink, ink-muted, line, accent, ...).
- Geist + Geist Mono (latin-ext), pill buttons, thin borders, generous whitespace.
- Light and dark mode via `data-mode`; never hard-code colors in components.
- Check every new page with Playwright + axe (`pnpm test:e2e`).
