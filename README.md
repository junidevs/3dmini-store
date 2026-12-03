<p align="center">
  <img src="docs/assets/logo.svg" alt="" width="96" height="96">
</p>

<h1 align="center">3dmini-store</h1>

<p align="center">
  <strong>An open-source shop for 3D-printed miniatures, with an interactive 3D product stage.</strong>
</p>

<p align="center">
  A storefront, a back office, an API and a background worker in one TypeScript monorepo. Prices
  are calculated on the server, stock cannot be oversold, and one command starts the whole stack
  locally with no accounts or keys.
</p>

<p align="center">
  <a href="https://github.com/junidevs/3dmini-store/actions/workflows/ci.yml"><img src="https://github.com/junidevs/3dmini-store/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/junidevs/3dmini-store/actions/workflows/security.yml"><img src="https://github.com/junidevs/3dmini-store/actions/workflows/security.yml/badge.svg?branch=main" alt="Security"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Node.js-24-5fa04e?logo=nodedotjs&logoColor=white" alt="Node.js 24">
  <img src="https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white" alt="TypeScript 6">
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs&logoColor=white" alt="NestJS 12">
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 17">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#what-is-inside">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#tests">Tests</a> ·
  <a href="#working-with-ai-agents">AI agents</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

## Screenshots

![Product page with the 3D stage in dark mode](docs/assets/product-dark.png)

<details>
<summary>More screenshots</summary>

![Product page in light mode](docs/assets/product-light.png)
![Home page](docs/assets/home-light.png)

</details>

The screenshots show demo content: the figure is a generated placeholder model, and product photos
are placeholders.

## What is inside

- **3D product stage.** Upload a GLB and the worker produces a desktop version (up to 300k
  triangles) and a phone version (up to 60k). The viewer has five light setups, raw resin and
  wireframe views, AR links and a tested limit on idle CPU use.
- **Stock that cannot be oversold.** Checkout reserves stock with conditional updates, and
  reservations expire. Concurrency tests cover limited drops.
- **Prices calculated on the server.** Money is stored as integer minor units. The shop handles VAT,
  coupons and the EU rule to show the lowest price of the last 30 days.
- **Reliable side effects.** Events go through a transactional outbox to idempotent consumers, with
  PostgreSQL as both the database and the job queue.
- **Full order lifecycle.** Guest checkout, passkeys, order tracking, withdrawals, claims with
  photos, reviews from verified buyers and support tickets.
- **Back office (in Polish).** Catalogue, page builder, orders, production queue, packaging,
  reconciliation, reports and an audit log.
- **Operations as code.** Terraform, signed container images, start-first deploys with rollback, and
  encrypted backups with restore drills.

## Quick start

You need Docker with Compose v2.

```bash
docker compose up --build
```

| Service | Address |
| --- | --- |
| Storefront | http://localhost:3000 (English: http://localhost:3000/en) |
| Back office | http://localhost:3001 |
| API health check | http://localhost:4000/v1/health/ready |
| Mailpit (catches all e-mail) | http://localhost:58025 |
| PostgreSQL | `postgres://app:app@localhost:55432/app` |

The first start applies the migrations and adds demo products. Payments use a local simulator.
Anyone who can open the local back office is signed in as the owner, so **do not expose this setup
to the internet**. To start again with an empty database, run `docker compose down -v`.

To run only the storefront on recorded data, without Docker (needs Node.js 24):

```bash
corepack enable && pnpm install
pnpm dev:mock
```

## Architecture

```mermaid
flowchart LR
  Browser --> Web["Storefront<br/>Next.js"]
  Staff --> Admin["Back office<br/>Next.js"]
  Web --> API["API<br/>NestJS + Fastify"]
  Admin --> API
  API --> DB[("PostgreSQL<br/>data, outbox, jobs")]
  Worker["Worker<br/>NestJS + pg-boss"] --> DB
  API --> Files[("Files<br/>local disk or S3 / R2")]
  Worker --> Files
  Worker --> Mail["E-mail, invoices"]
  API --> Pay["Stripe or simulator"]
```

It is a modular monolith written in strict TypeScript, in a pnpm and Turborepo workspace. Each table
has one owning module. A check in CI fails on new writes across module boundaries and tracks the 47
that still exist.

| Path | Contents |
| --- | --- |
| `apps/web`, `apps/admin` | Storefront and back office (Next.js 16, React 19, Tailwind CSS 4) |
| `apps/api`, `apps/worker` | API and background jobs (NestJS 12) |
| `packages/three` | 3D product stage (React Three Fiber) |
| `packages/storage` | File storage for a local disk or S3 / Cloudflare R2 |
| `packages/contracts`, `packages/db` | Zod schemas and pricing rules; Drizzle schema and migrations |
| `packages/ui`, `packages/blocks`, `packages/mocks` | UI components, page blocks, API mocks |
| `infra` | Terraform and production deployment |

Start with [module ownership](docs/architecture/modules.md), the
[architecture decisions](docs/adr/) and the [threat model](docs/security/threat-model.md). All
documentation is listed in [docs/README.md](docs/README.md).

## Tests

```bash
pnpm verify:quick                 # lint, types, unit tests, module boundaries
pnpm test:integration             # PostgreSQL and an S3 emulator (needs Docker)

# With the Docker stack running:
bash scripts/smoke.sh
node scripts/e2e-flow.mjs         # a complete purchase through the API
pnpm exec playwright install chromium
pnpm test:e2e --project=chromium  # browser, accessibility and 3D performance tests

bash scripts/pitr-drill.sh        # database backup and point-in-time restore
```

## Working with AI agents

The project was built by an AI coding agent working with a human owner, and the setup is part of the
repository:

- [AGENTS.md](AGENTS.md) holds the rules and the project map, with a shorter guide for each app.
- [.agents/skills](.agents/skills) has 21 short skills that say when to use them and how to check the
  result. `pnpm install` links them for Claude Code and Cursor.
- [.claude](.claude) has review subagents, commands, and hooks that block edits to migrations and
  `.env` files. Its stop hook runs `pnpm verify:quick` at the end of each turn.

## Project status

This is a working reference project, not a finished product:

- It has not run in production. Cloudflare, R2, Backblaze, Better Stack, live Stripe and the
  invoicing service have not been tested with real accounts. Shipping labels come from a fake
  adapter.
- 3D performance is tested without a graphics card, so check it on your own devices.
- The legal texts are placeholders. The consumer-law and tax features target Poland and the EU and
  **are not legal or tax advice**. Have them reviewed before you sell anything.
- The packages are not published to npm.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report
vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE) © 2026 junidevs. You can use, change and sell this software, including commercially,
as long as you keep the copyright and licence notice. It is provided **"as is", without warranty**,
and the author is not liable for any problems that come from using it; the licence has the exact
terms. Bundled fonts and the Draco decoder have
[their own licences](THIRD_PARTY_NOTICES.md).
