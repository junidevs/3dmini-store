# ADR-0004: VPS provider and hosting topology

- Status: Accepted (plan size re-verified at order time)
- Date: 2026-11-23

## Context
One fixed-price EU VPS runs web, admin, api, worker and PostgreSQL in Docker Compose, behind
Cloudflare Tunnel. BUDGET_CAP is [XXXXX] PLN/month (ADR-0001), which also covers the domain, GitHub
Team seats and the second backup copy. Hetzner raised cloud prices twice in 2026 (1 April for
all products; 15 June for new orders: CX/CAX about +30-40%, CPX/CCX much more). Third-party
trackers report CX/CAX stock shortages in Oct-Nov 2026 (unverified).

## Decision
- **Primary: Hetzner Cloud**, location `fsn1`/`nbg1` (Germany) or `hel1` (Finland), shared vCPU
  line (CX x86 or CAX Arm), target size **4 vCPU / 8 GB RAM / 80 GB SSD**. Reported CX33 price
  after June 2026: about EUR 25.47/month net - within the cap.
- **Fallback: OVHcloud VPS** (EU region, comparable plan), then Scaleway. The Terraform `vps`
  module is provider-specific; the rest of the stack only needs Ubuntu 24.04 + Docker.
- **Hard ceiling for compute: EUR 35/month net.** If no plan of the target size fits, use
  4 GB RAM; image builds already run in GitHub Actions, not on the box.
- Images are built multi-arch (`linux/amd64`, `linux/arm64`) so CAX (Arm) works.
- No public HTTP ingress: the firewall allows outbound traffic and SSH from an allowlist only
  (break-glass). HTTP enters through `cloudflared` (Cloudflare Tunnel).

## Consequences
- The owner verifies price and stock in the Hetzner console before `terraform apply` and records
  the chosen plan in `docs/setup/deploy.md`.
- Moving vendor = new `vps` module + restore from backup (RTO <= 2 h runbook).

## Sources (checked 2026-11-23)
- https://www.tomshardware.com/tech-industry/hetzner-to-raise-prices-by-up-to-37-percent-from-april-1
- https://wz-it.com/en/blog/hetzner-price-increase-june-2026-cpx-ccx-alternatives/
- https://findstack.com/resources/hetzner-price-increase-2026
