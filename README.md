# DevPilot

**Your Personal AI Development Workspace**: a project-centric control plane around AI-assisted software development. It does not replace your IDE: it keeps projects, tasks, AI tool/model registries, agent profiles (configuration only) and project knowledge in one place.

**Status:** MVP in development. Plan: [`ROADMAP.md`](ROADMAP.md) (vertical slices S0–S8). Progress: [GitHub Project “DevPilot MVP”](https://github.com/users/PatyaiKasha/projects/1).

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

## Scripts (repository root)

| Script | What it does |
|---|---|
| `pnpm dev` | Runs `dev` in every workspace that has it, in parallel |
| `pnpm build` | Runs `build` in every workspace that has it |
| `pnpm test` | Runs `test` in every workspace that has it, then `test:repo` |
| `pnpm test:repo` | Repository-level tests in `test/` (Claude Code hooks) |
| `pnpm lint` | ESLint (JS) and Stylelint (CSS Modules) across the repo |
| `pnpm openapi [file]` | Write the API's OpenAPI document (default `apps/api/openapi.json`, gitignored) |
| `pnpm db:up` / `pnpm db:down` | Start / stop local PostgreSQL (docker compose) |
| `pnpm db:migrate` | `prisma migrate dev` against `DATABASE_URL` |
| `pnpm db:seed` | Run the repeatable seed runner |
| `pnpm db:reset:test` | Wipe the `_test` database and apply all migrations |

## Repository layout

```text
apps/
  web/          Next.js Pages Router frontend (JavaScript, CSS Modules)
  api/          Fastify HTTP API under /api/v1
packages/
  contracts/    Shared Zod schemas: the machine-readable API contract
  database/     Prisma schema, migrations, seed
docs/           Product, MVP, architecture and API contract documents; ADRs
```

Workspaces are added by their S0 issues. A folder appears when its issue is implemented; no empty placeholder packages are created.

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
| [`docs/03-BACKEND_ARCHITECTURE.md`](docs/03-BACKEND_ARCHITECTURE.md) | Backend architecture, data model, DTO mapping |
| [`docs/02-MVP_IMPLEMENTATION_PLAN.md`](docs/02-MVP_IMPLEMENTATION_PLAN.md) | MVP scope, epics, screen checklists, QA plan |
| [`docs/01-PRODUCT_BLUEPRINT.md`](docs/01-PRODUCT_BLUEPRINT.md) | Product vision and UX direction |
| [`docs/adr/`](docs/adr/) | Architecture decision records |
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

Not in the MVP, and never shown as working: AI provider calls, agent execution, workflow engine, execution sessions, IDE control or telemetry, GitHub sync, live pricing, Worker/Redis/BullMQ, SSE/WebSockets, multi-user collaboration. An enabled agent profile is saved configuration, not a running agent.

## License

Licensed under the [Apache License 2.0](LICENSE).
