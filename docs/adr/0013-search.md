# ADR-0013: Client-side instant search

- Status: Accepted (implemented in slice S3)
- Date: 2026-11-23

## Decision
MiniSearch 7.x (smaller than Orama, prefix + fuzzy, custom tokenizer folding Polish diacritics).
The worker rebuilds one index JSON per locale and market on publish events
(`catalog.product_published`, `pricing.price_changed`) and uploads it to R2 under a content-hash
name. The storefront loads it lazily on first focus of the search box. Synonyms (rycerz/knight)
are data edited in admin. `SearchPort` allows a Meilisearch adapter once the catalog passes
~1,000 items.

## Consequences
Search costs no server CPU. Index budget: 150 kB gzip per locale at 100 products.
