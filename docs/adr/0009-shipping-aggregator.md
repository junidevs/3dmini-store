# ADR-0009: Shipping through one aggregator (Furgonetka, Apaczka fallback)

- Status: Accepted (API details verified in slices S6/S7)
- Date: 2026-11-23

## Decision
One `ShippingPort` (rates, pickup points, labels, pickups, tracking webhooks, COD) with:
- `FurgonetkaAdapter` - primary, OAuth2 client, sandbox flag;
- `ApaczkaAdapter` - fallback behind the same port;
- `FakeShippingAdapter` - local dev and tests (deterministic rates, fake PDF labels).

Broker rates at launch, no carrier contracts. Parcel profiles per product drive dimensions,
weight and InPost locker size. Every parcel is insured at order value; no insurance upsell.

## Consequences
Carriers and methods are data (shipping methods table + flags). Allegro shipping (P1) is another
adapter behind the same port.
