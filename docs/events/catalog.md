# Domain event catalog

Events are published through the transactional outbox (ADR-0011). Payload schemas live in
`packages/contracts/src/events` (Zod), versioned by `version`. Consumers are idempotent
(`inbox_events`). Names: `<context>.<past_tense_fact>`.

| Event | Producer | Key payload | Consumers |
| --- | --- | --- | --- |
| `catalog.product_published` | catalog | productId, locales | search (rebuild index), seo (IndexNow), cache revalidation |
| `catalog.product_unpublished` | catalog | productId | search, cache revalidation |
| `catalog.back_in_stock` | admin (drop release) | productId | stock alert / waitlist e-mails |
| `media.model_uploaded` | admin (3D upload) / migration 0007 | mediaId | worker optimises the model into high and low variants (ADR-0031) |
| `identity.signed_in` | identity | customerId, method, device | login alert e-mail (new device) |
| `pages.page_published` | themes-and-pages | pageId, key | cache revalidation |
| `pricing.price_changed` | pricing | variantId, currency, old, new | price_history (same tx), search, Merchant feed |
| `settings.setting_changed` | flags-and-settings | key, version | all processes (NOTIFY), audit |
| `inventory.stock_reserved` | inventory | reservationId, lines, expiresAt | analytics |
| `inventory.reservation_released` | inventory | reservationId, reason | waitlist |
| `inventory.low_stock` | inventory | variantId, available | admin alert |
| `orders.order_placed` | orders | orderId, totals snapshot | notifications, production, analytics |
| `payments.payment_succeeded` | payments | orderId, paymentId, method | orders, invoicing, notifications |
| `payments.payment_failed` | payments | orderId, reason | notifications (retry link) |
| `payments.dispute_opened` | payments | paymentId | admin task |
| `orders.order_line_status_changed` | orders | lineId, from, to | notifications, customer timeline |
| `orders.order_cancelled` | orders | orderId, by | inventory, payments (refund) |
| `production.print_job_failed` | production | jobId, reason | admin alert |
| `production.resin_low` | production | resinId, ml | admin alert |
| `shipping.label_created` | shipping | shipmentId, tracking | notifications |
| `shipping.shipment_delivered` | shipping | shipmentId, deliveredAt | orders, withdrawal period start, review request |
| `returns.withdrawal_submitted` | returns | withdrawalId, lines | notifications (durable acknowledgment), refunds |
| `returns.claim_submitted` | returns | claimId, riskScore | admin review console |
| `finance.invoice_issued` | finance | invoiceId, orderId | notifications |
| `support.ticket_created` | support | ticketId | SLA timers |

Analytics events (client taxonomy, not outbox) are listed in `packages/contracts/src/analytics`
and in MASTER_PROMPT `<seo_and_analytics>`.
