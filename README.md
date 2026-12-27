# DevPilot

**Your Personal AI Development Workspace**: a project-centric control plane around AI-assisted software development. It does not replace your IDE: it keeps projects, tasks, AI tool/model registries, agent profiles (configuration only) and project knowledge in one place.

**Status:** MVP complete; see the [known limitations](docs/06-KNOWN_LIMITATIONS.md). Plan: [`ROADMAP.md`](ROADMAP.md) (vertical slices S0–S8). Progress: [GitHub Project “DevPilot MVP”](https://github.com/users/PatyaiKasha/projects/1).

## Requirements

- **Node.js 26 LTS**: pinned in `.nvmrc` and `engines` (installs fail on other majors)
- **pnpm 12**: pinned in `packageManager` (enable with `corepack enable`, or install pnpm 12)
- **Docker** with Compose: local PostgreSQL 17 (`compose.yaml`)

## Setup

```bash
git clone https://github.com/PatyaiKasha/devpilot.git
cd devpilot
cp .env.example .env
pnpm install      # also generates the Prisma Client
pnpm db:up        # PostgreSQL 17 on localhost:5432 (databases devpilot and devpilot_test)
pnpm db:migrate   # apply migrations to the development database
pnpm lint
pnpm test         # database tests reset devpilot_test first
```

To use DevPilot rather than develop it, see [`docs/05-LOCAL_INSTALLATION.md`](docs/05-LOCAL_INSTALLATION.md).

## Scripts (repository root)

| Script | What it does |
|---|---|
| `pnpm dev` | Runs `dev` in every workspace that has it, in parallel |
| `pnpm build` | Runs `build` in every workspace that has it |
| `pnpm test` | Runs `test` in every workspace that has it, then `test:repo` |
| `pnpm test:repo` | Repository-level tests in `test/` (Claude Code hooks) |
| `pnpm test:e2e` | Playwright E2E tests in `e2e/` (builds and starts the API and web app itself) |
| `pnpm lint` | ESLint (JS) and Stylelint (CSS Modules) across the repo |
| `pnpm openapi [file]` | Regenerate the published OpenAPI document [`docs/openapi.json`](docs/openapi.json), or write it to another file |
| `pnpm local:install` | Install or update DevPilot on this computer ([guide](docs/05-LOCAL_INSTALLATION.md)) |
| `pnpm local:start` / `pnpm local:status` | Run the installed DevPilot until Ctrl+C / check its health |
| `pnpm local:restore [dump]` | Replace the installed DevPilot's data with a backup, or list the backups |
| `pnpm db:up` / `pnpm db:down` | Start / stop local PostgreSQL (docker compose) |
| `pnpm db:migrate` | `prisma migrate dev` against `DATABASE_URL` |
| `pnpm db:seed` | Run the repeatable seed runner |
| `pnpm db:reset:test` | Wipe the `_test` database and apply all migrations |

## Repository layout

```text
apps/
  web/          Next.js Pages Router frontend (JavaScript, CSS Modules)
  api/          Fastify HTTP API under /api/v1
  worker/       Runs queued agent executions with Claude Code (after the MVP)
packages/
  contracts/    Shared Zod schemas: the machine-readable API contract
  database/     Prisma schema, migrations, seed
docs/           Product, MVP, architecture and API contract documents; ADRs
e2e/            Playwright end-to-end tests (config: playwright.config.js)
```

Workspaces are added by their S0 issues. A folder appears when its issue is implemented; no empty placeholder packages are created.

## Tests

| Layer | Tool | Where | Database |
|---|---|---|---|
| Unit, contract, API integration | Vitest | `packages/*/test`, `apps/*/test`, `test/` | `devpilot_test` |
| End-to-end | Playwright | `e2e/` | `devpilot_test` (run `pnpm db:reset:test` first) |

API tests run the Fastify app in-process (`app.inject`); they cover 401, 404 for
unknown routes, the error envelope, the request ID and, against `devpilot_test`,
the business endpoints (each test file scopes its records to its own actor). The E2E tests run
the real processes: `playwright.config.js` starts the API on port 4100, a second
API whose workspace is empty on port 4101 and a production build of the web app
on port 3100, so a running `pnpm dev` is left alone. They cover the MVP plan §11
journeys and edge cases, the empty and error states of every screen, and
accessibility (axe-core rules, keyboard and focus, narrower widths). Install the browser once with `pnpm exec playwright install chromium`.
On failure the HTML report is in `playwright-report/` (CI uploads it with the
traces as the `playwright-report` artifact).

### Test database lifecycle

Tests never touch the development database `devpilot`. They use `devpilot_test`
(`TEST_DATABASE_URL`, else `DATABASE_URL`), and every reset refuses a database
whose name does not end in `_test`.

1. **Create:** `pnpm db:up` creates `devpilot_test` next to `devpilot` the first
   time the volume is initialized. In CI the PostgreSQL service creates it.
2. **Migrate and reset:** `pnpm db:reset:test` drops everything in
   `devpilot_test` and applies all committed migrations. Database test suites
   do the same before they run, so the database always matches the migrations
   of the current branch. API test suites only apply pending migrations
   (`prisma migrate deploy`), never wipe.
3. **Data:** each test creates the records it needs. Tests never rely on data
   left by another test or on seed data.
4. **After a schema change:** add the migration (`pnpm db:migrate`), then run
   `pnpm test`; the reset applies it to `devpilot_test`.
5. **Start over:** `pnpm db:reset:test` recreates `devpilot_test`;
   `pnpm --filter @devpilot/database exec prisma migrate reset` recreates the
   database of `DATABASE_URL` (this deletes its data). Never run
   `docker compose down -v`: the volume also holds the real data of a
   [local installation](docs/05-LOCAL_INSTALLATION.md).

Details: [`packages/database/README.md`](packages/database/README.md).

## Conventions

- JavaScript only (ESM), no TypeScript or TSX.
- React function components and hooks; Next.js **Pages Router** only, with no App Router APIs.
- CSS Modules only; no styled-components.
- kebab-case file and folder names (enforced by ESLint; Next.js `_app.js` and `[param].js` excepted).
- ESLint and Stylelint, no Prettier.

## Documentation map

| Document | Role |
|---|---|
| [`ROADMAP.md`](ROADMAP.md) | **The single plan**: slices, decision gates, Definition of Done |
| [`docs/04-API_CONTRACTS.md`](docs/04-API_CONTRACTS.md) | **Authoritative** HTTP API contract and DTOs |
| [`docs/05-LOCAL_INSTALLATION.md`](docs/05-LOCAL_INSTALLATION.md) | Installing, starting and updating DevPilot on the owner's computer |
| [`docs/06-KNOWN_LIMITATIONS.md`](docs/06-KNOWN_LIMITATIONS.md) | What the MVP does not do, or does with a catch |
| [`docs/openapi.json`](docs/openapi.json) | OpenAPI 3.1 document, generated from the routes (`pnpm openapi`) |
| [`docs/03-BACKEND_ARCHITECTURE.md`](docs/03-BACKEND_ARCHITECTURE.md) | Backend architecture, data model, DTO mapping |
| [`docs/02-MVP_IMPLEMENTATION_PLAN.md`](docs/02-MVP_IMPLEMENTATION_PLAN.md) | MVP scope, epics, screen checklists, QA plan |
| [`docs/01-PRODUCT_BLUEPRINT.md`](docs/01-PRODUCT_BLUEPRINT.md) | Product vision and UX direction |
| [`docs/adr/`](docs/adr/) | Architecture decision records |
| [`docs/research/`](docs/research/) | Findings of technical probes (observations, not contracts) |
| [`DECISIONS_AND_OPEN_QUESTIONS.md`](DECISIONS_AND_OPEN_QUESTIONS.md) | Decision log, open questions |
| [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) | Product summary and MVP non-goals |
| [`AGENT_HANDOFF.md`](AGENT_HANDOFF.md) | Instructions for AI agents joining the project |
| [`CLAUDE.md`](CLAUDE.md) | Claude Code project instructions; shared settings and hooks in `.claude/` |

### Source-of-truth hierarchy

- `docs/04-API_CONTRACTS.md` is the authoritative API contract (owner decision, 13 December 2026).
- `packages/contracts` is its machine-readable implementation; backend, frontend, database mapping and OpenAPI conform to it.
- Product scope and MVP priorities come from the Product Blueprint and the MVP Implementation Plan.
- If documents disagree, follow the API contract for API-level details and update the conflicting document. Never choose a conflicting definition silently.

## MVP boundary

Not in the MVP, and never shown as working: AI provider calls, workflow engine, execution sessions, IDE control or telemetry, GitHub sync (after the MVP the project page shows GitHub data, read-only, [ADR-006](docs/adr/ADR-006-github-read-access.md), and a task can be filled in from a Jira issue, [ADR-007](docs/adr/ADR-007-jira-task-import.md)), live pricing, Worker/Redis/BullMQ, SSE/WebSockets, multi-user collaboration. An enabled agent profile is saved configuration, not a running agent.

Agent executions are the one exception: after the MVP, limited to ADR-005 (files only, local installation). A run has one agent, or one that starts others added to the run, so far through the API only ([ADR-008](docs/adr/ADR-008-orchestrated-runs.md)). The web application starts and shows them as **Runs**, the API keeps the queue (contract §8.10), and a separate [worker](apps/worker/README.md) starts Claude Code. After your review it commits the changes of a run if you ask for it, and it never pushes. Read the changes of a run before you run anything in the project ([remaining risks](docs/research/worker-security-review.md#remaining-risks)).

## License

Licensed under the [Apache License 2.0](LICENSE).
