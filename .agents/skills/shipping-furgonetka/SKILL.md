---
name: shipping-furgonetka
description: 'Shipping methods, delivery estimates, labels, tracking and packing. Use when changing delivery options, ETA, shipments or packaging data.'
---

# shipping-furgonetka

- Methods and pickup points: `SHIPPING_METHODS`, `PICKUP_POINTS` in `packages/contracts/src/commerce/index.ts`.
- ETA: `estimateDelivery()` (`packages/contracts/src/commerce/eta.ts`) - lead time + cut-off + transit + holidays.
- Labels: `AdminOpsService.createShipment()` (fake adapter) and `AdminLaunchService.packOut()`
  (packaging catalog -> grams per material, insured value = order total).
- Real Furgonetka adapter needs the owner's account (ADR-0009); keep the same port shape.
