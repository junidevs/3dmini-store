# Compliance register (EU / PL)

Not legal advice. Items marked **Lawyer** or **Accountant** need a professional before launch.
Company data is `[XXXXX]` until the owner provides it (PLAN open questions).

| Area | Requirement | Where implemented | Status |
| --- | --- | --- | --- |
| Withdrawal function | Art. 11a CRD (since 19 June 2026): "Odstąp od umowy tutaj" -> form -> "Potwierdź odstąpienie" -> acknowledgment e-mail on a durable medium | order page, guest lookup, footer, every order e-mail; `withdrawals` append-only | done; **Lawyer**: final Polish wording |
| Withdrawal period | 14 days from delivery per line; custom-made exception for painted commissions | `withdrawal.period_days`, order view | done |
| Refund deadline | 14 days from the statement, original method, standard shipping included | admin returns shows the deadline; refunds audited | done |
| Order button | "Zamawiam z obowiązkiem zapłaty" | checkout submit | done; **Lawyer** |
| Pre-contract info | identity, address, prices incl. VAT, delivery cost and date, withdrawal function | product page, checkout, `legal:*` pages | drafts; **Lawyer** + `[XXXXX]` company data |
| Omnibus | lowest price of the last 30 days on every reduction | `price_history`, PriceTag | done |
| Reviews notice | verification notice when reviews launch | P1 | n/a |
| GDPR | consent records, export (Art. 15/20), deletion (Art. 17), retention | account -> Dane i prywatność; orders/invoices kept 5 years (tax law), unlinked from the account | done; **Lawyer**: privacy policy text |
| Cookies / ePrivacy | consent before analytics; withdraw as easily as given | consent banner + footer "Ustawienia cookies"; GA4 Consent Mode v2 default denied, PostHog only after consent | done |
| Breach procedure | 72 h notification to UODO | `docs/runbooks/` incident notes; **Lawyer**: procedure | open |
| GPSR | product safety info, responsible person, 14+ collector label | product page safety block, packing slip | done; `[XXXXX]` responsible person |
| PPWR / EPR | packaging catalog, weights per shipment, registrations per destination (BDO PL, LUCID DE) | admin -> Opakowania i EPR, daily EPR check task | done; `[XXXXX]` BDO number |
| Accessibility (EAA) | WCAG 2.2 AA, accessibility statement | axe in Playwright (CI), Lighthouse a11y >= 0.95, `legal:accessibility` | done (draft statement) |
| VAT | VAT active from launch; OSS when EU markets open; B2B reverse charge after VIES | `tax.regime`, markets | **Accountant** |
| KSeF | B2B e-invoices through the invoicing SaaS (Fakturownia) | InvoicingPort `FakturowniaAdapter` | **Accountant**: start date for this taxpayer |
| Invoices / corrections | invoice after payment; credit note per refund | worker: invoice + KOR numbering (fake) or task for Fakturownia | done |
| DSA | notice-and-action when user content (reviews, gallery) launches | P1 | n/a |
| PCI DSS | SAQ A: card data only on Stripe (hosted Checkout) | PaymentPort | done |
| US | DDP duties, sales-tax nexus | P1 | n/a |

Review this register before launch and after every legal change.
