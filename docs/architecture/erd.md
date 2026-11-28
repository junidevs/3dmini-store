# Data model (ERD)

Target P0 model. Tables are added by the slice that needs them; the Phase 2 foundation migration
creates the tables marked **[F]** (implemented in `packages/db/src/schema`). All money columns
are `bigint` minor units + `char(3)` currency (ADR-0020). Every content entity carries
`is_placeholder boolean` (launch checklist). Timestamps are `timestamptz`.

## Catalog, themes, pages, media

```mermaid
erDiagram
  categories ||--o{ category_translations : has
  categories ||--o| category_themes : styled_by
  categories ||--o{ products : groups
  products ||--o{ product_translations : has
  products ||--o{ product_reviews : reviewed_by
  products ||--o{ variants : has
  products ||--o{ product_media : shows
  media_assets ||--o{ product_media : used_in
  variants ||--o{ variant_prices : priced
  variants ||--o{ price_history : history
  variants ||--|| inventory_levels : stock
  pages ||--o{ page_versions : versions
  categories ||--o| pages : landing

  categories { uuid id PK "[F]"
    text slug UK
    uuid parent_id FK
    int position
    timestamptz publish_at
    timestamptz unpublish_at
    bool is_placeholder }
  category_translations { uuid category_id PK "[F]"
    text locale PK
    text name
    text slug
    text description }
  category_themes { uuid category_id PK "[F]"
    jsonb tokens "whitelisted, AA-checked" }
  products { uuid id PK "[F]"
    text slug UK
    uuid category_id FK
    text product_type "single|kit|bundle|base|spare_part|limited"
    text availability "in_stock|made_to_order|preorder"
    int part_count
    bool assembly_required
    jsonb craft_specs
    timestamptz publish_at
    bool is_placeholder }
  product_translations { uuid product_id PK "[F]"
    text locale PK
    text name
    text slug
    text description
    text series "ADR-0029" }
  product_reviews { uuid id PK "ADR-0030"
    uuid product_id FK
    uuid customer_id FK "unique with product_id"
    uuid order_line_id UK "proof of purchase"
    int rating "1-5"
    text body
    text status "pending|published|rejected"
    text reply }
  variants { uuid id PK "[F]"
    uuid product_id FK
    text sku UK
    int scale_mm "28|32|54|75"
    text finish "unpainted|painted"
    text tax_class }
  variant_prices { uuid variant_id PK "[F]"
    char currency PK
    bigint amount_minor
    bigint compare_at_minor }
  price_history { bigserial id PK "[F]"
    uuid variant_id FK
    char currency
    bigint amount_minor
    timestamptz valid_from }
  inventory_levels { uuid variant_id PK "[F]"
    int on_hand
    int reserved "CHECK 0..on_hand" }
  media_assets { uuid id PK "[F]"
    text kind "image|poster|turntable|glb|usdz"
    text url
    int width
    int height
    text alt_pl
    text alt_en
    bool is_placeholder
    text status "processing|ready|failed (ADR-0031)"
    text source_key "private original"
    text low_url "phone variant"
    jsonb processing "triangles and bytes report" }
  product_media { uuid product_id PK "[F]"
    uuid media_id PK
    int position }
  pages { uuid id PK "[F]"
    text key UK "home|category:<slug>|legal:<slug>"
    timestamptz publish_at }
  page_versions { uuid id PK "[F]"
    uuid page_id FK
    text locale
    jsonb blocks "Zod-validated"
    text status "draft|published|archived"
    bool is_placeholder }
```

## Platform, markets, tax, flags, audit, jobs

```mermaid
erDiagram
  markets { char country_code PK "[F]"
    char currency
    bool enabled
    text epr_registration_id }
  vat_rates { uuid id PK "[F]"
    char country_code
    text tax_class
    int rate_bp
    date valid_from }
  platform_settings { text key PK "[F]"
    jsonb value
    int version
    timestamptz updated_at
    uuid updated_by }
  platform_setting_versions { bigserial id PK "[F]"
    text key
    jsonb value
    int version
    uuid changed_by
    timestamptz changed_at }
  feature_flags { text key PK "[F]"
    bool enabled
    jsonb rules
    text description }
  audit_logs { bigserial id PK "[F]"
    timestamptz at
    text actor_type
    uuid actor_id
    text action
    text entity
    text entity_id
    jsonb diff
    bytea prev_hash
    bytea hash "hash chain, append-only" }
  outbox_events { uuid id PK "[F]"
    text type
    int version
    text aggregate_id
    jsonb payload
    timestamptz occurred_at
    timestamptz published_at
    int attempts
    text status "pending|published|dead" }
  inbox_events { text consumer PK "[F]"
    uuid event_id PK
    timestamptz processed_at }
  idempotency_keys { text scope PK "[F]"
    text key PK
    bytea request_hash
    int status_code
    jsonb response
    text state "in_flight|done"
    timestamptz expires_at }
  processed_webhook_events { text provider PK "[F]"
    text event_id PK
    timestamptz processed_at }
  staff_users { uuid id PK "[F]"
    text email UK
    text role "owner|ops|production|support|content"
    bool active }
  sessions { uuid id PK "[F]"
    bytea token_hash UK
    text subject_type "customer|staff"
    uuid subject_id
    timestamptz idle_expires_at
    timestamptz absolute_expires_at
    timestamptz revoked_at }
```

## Commerce (slices S4-S9, summary)

```mermaid
erDiagram
  customers ||--o{ carts : owns
  carts ||--o{ cart_lines : has
  cart_lines }o--|| variants : of
  stock_reservations }o--|| variants : holds
  carts ||--o{ stock_reservations : creates
  customers ||--o{ orders : places
  orders ||--o{ order_lines : has
  order_lines ||--o{ order_line_status_history : transitions
  orders ||--o{ payments : paid_by
  payments ||--o{ refunds : refunded
  orders ||--o{ shipments : shipped_in
  shipments ||--o{ shipment_packaging : packed_with
  packaging_items ||--o{ shipment_packaging : used
  order_lines ||--o{ withdrawals : withdrawn
  order_lines ||--o{ claims : claimed
  claims ||--o{ claim_evidence : proves
  orders ||--o{ invoices : invoiced
  drops ||--o{ drop_claims : caps
  products ||--o{ production_profiles : made_with
  print_jobs }o--|| printers : runs_on
  print_jobs }o--|| resins : uses
  tickets }o--o| orders : about
```

Order line states (ADR in S7): `pending_payment, awaiting_cod, paid, reserved, in_production,
quality_check, painting, packing, ready_to_ship, shipped, delivered, cancelled,
return_requested, returned, refunded, partially_refunded, backordered`. Illegal transitions
throw and are tested.
