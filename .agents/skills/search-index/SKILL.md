---
name: search-index
description: Client-side search index and search UX.
---

# search-index

- Index: `GET /v1/search/index` (small JSON), client in `apps/web/src/components/search.tsx`.
- PL/EN synonyms, fuzzy prefix, recent searches; events `search_*` via `track()`.
- Switch to Meilisearch behind the same port only after ~1000 products (ADR-0013).
