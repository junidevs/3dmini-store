---
name: search-index
description: 'The client-side product search index and search UX. Use when changing search, synonyms, suggestions or the index payload.'
---

# search-index

- Index: `GET /v1/search/index` (small JSON), client in `apps/web/src/components/search.tsx`.
- PL/EN synonyms, fuzzy prefix, recent searches; events `search_*` via `track()`.
- Switch to Meilisearch behind the same port only after ~1000 products (ADR-0013).
