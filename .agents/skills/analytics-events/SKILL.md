---
name: analytics-events
description: Typed analytics taxonomy, consent, attribution.
---

# analytics-events

- Events: `ANALYTICS_EVENTS` in `packages/contracts/src/analytics`; send with `track()` from
  `apps/web/src/components/analytics.tsx` (no-op without consent or keys).
- GA4 with Consent Mode v2 (default denied), PostHog EU capture API; keys read at runtime.
- UTM/click ids captured on landing and stored on the order (`orders.attribution`).
