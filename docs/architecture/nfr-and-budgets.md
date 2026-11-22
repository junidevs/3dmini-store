# Non-functional requirements and budgets

## Performance (p75, mobile, field data from web-vitals RUM; Lighthouse CI in lab)
| Metric | Budget |
| --- | --- |
| LCP | < 2.0 s |
| INP | < 200 ms |
| CLS | < 0.05 |
| Route JS (gzip, excluding 3D chunk) | < 170 kB |
| 3D low LOD GLB | 150-400 kB |
| 3D high LOD GLB | <= 3 MB mobile, <= 6 MB desktop |
| Turntable (24-36 AVIF frames) | 300-600 kB |
| Search index per locale (100 products) | < 150 kB gzip |
| API p95 (read endpoints) | < 300 ms |
| API p95 (reserve / checkout) | < 500 ms |

## Capacity
- Baseline about 50k sessions/month; drop spike x20 within 10 minutes.
- Drop target: 200 reservation requests/s for 60 s on the 4 vCPU VPS with zero oversell
  (k6 test before launch, slice S11).

## Reliability
| SLO | Target |
| --- | --- |
| Checkout availability (monthly) | 99.5% |
| Webhook processing lag | < 60 s |
| Outbox lag | < 30 s |
| Reservation leaks | 0 |
| Backup age | < 26 h (dump), < 5 min (WAL) |
| RPO / RTO | <= 5 min / <= 2 h |

## Security
OWASP ASVS 5.0 Level 2 baseline, Level 3 for payments, admin and identity. PCI DSS SAQ-A.
No high/critical findings open at release.

## Accessibility
WCAG 2.2 AA (axe in CI, manual keyboard pass per slice). Page fully usable without 3D.

## Cost
BUDGET_CAP [XXXXX] PLN/month (ADR-0018); no usage-billed compute.

## Input limits (API)
| Limit | Value |
| --- | --- |
| JSON body | 64 kB (uploads use signed R2 URLs) |
| Array length in DTOs | 100 |
| String length | 2,000 (free text), 255 (names), 64 (codes) |
| Page size | default 24, max 100 |
| Request timeout | 10 s (api), 30 s (worker jobs with own timeouts) |
