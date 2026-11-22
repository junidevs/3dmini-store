# ADR-0015: Platform settings registry, feature flags and schedules

- Status: Accepted (registry + read path in Phase 2, admin editing in S10)
- Date: 2026-11-23

## Decision
- **Settings registry** in `packages/contracts/src/settings`: every key declares a Zod schema,
  default, unit, description, owner role and a `public` flag. Values live in
  `platform_settings` (current value + version) and `platform_setting_versions` (append-only
  history); each change writes an audit log entry. `SettingsService` caches values in memory and
  invalidates on PostgreSQL `LISTEN/NOTIFY` (`settings_changed`), so every process sees changes
  at once. Cross-key rules (reservation TTL >= Stripe expiry + 5 min) are checked by the registry.
- **Flags**: `feature_flags(key, enabled, rules jsonb)` evaluated only on the server. Kill
  switches: each payment method, COD, 3D viewer, checkout, maintenance mode. Market enablement
  per country lives in `markets.enabled`. PostHog is used only for A/B experiments.
- **Schedules**: `publish_at` / `unpublish_at` columns on products, categories, pages and drops
  are evaluated in queries; a worker job revalidates caches at the boundaries.

## Consequences
No business constant is hard-coded if an admin may need to change it.
