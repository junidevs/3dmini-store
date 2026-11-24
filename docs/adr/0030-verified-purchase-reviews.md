# ADR-0030: Verified-purchase product reviews

- Status: accepted
- Date: 2026-11-24
- Context: SPEC [P1] reviews; owner request "reviews after purchase in the account panel, like
  other shops"; PDP header shows stars only from real data (ADR-0029)

## Context

EU consumer law (Omnibus directive / UCPD as implemented in Poland) requires a shop that shows
reviews to say whether and how it checks that they come from real buyers, and forbids fake or
selectively suppressed reviews. The storefront had no reviews at all.

## Decisions

1. **Who can review.** A signed-in customer whose order (matched by account or by e-mail) has a
   line of the product in status `shipped` or `delivered`. One review per customer and product
   (`product_reviews` unique on customer + product, and on the proving order line). Editing
   sends the review back to moderation.
2. **Moderation.** Every new or edited review starts as `pending`. Support/content staff publish
   it or decline it with an internal reason (admin "Opinie"), optionally with a public reply.
   The admin page reminds that negative reviews must not be rejected for being negative.
   Every decision goes to the audit log.
3. **Display.** The product page shows the average (one decimal), count and 5..1 distribution
   of published reviews, the list with "verified purchase" and the variant bought, and a
   verification notice explaining the rules. JSON-LD gets `aggregateRating` only when there is
   at least one published review.
4. **Account.** "Reviews of your purchases" lists every shipped product with its review state
   and a form (1-5 stars as an accessible radio group, title, text, display name defaulting to
   "First L."). Errors use problem codes `review_not_allowed` and `review_exists`.
5. **Module boundary.** A new `reviews` module is the only writer of `product_reviews`; it reads
   orders to prove the purchase. The catalog read model reads published reviews for the rating.

## Consequences

- Photos in reviews (SPEC mentions them) are not part of this step; the claims upload pipeline
  can be reused later.
- A review request e-mail after delivery can link to `/konto#opinie` (follow-up).
- GDPR: account deletion sets `customer_id` to null; the review text stays as published
  (display name only, no e-mail is ever shown).
