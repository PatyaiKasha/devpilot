# DevPilot — MVP Roadmap (vertical slices)

**Status:** Proposed 13 December 2026; S0–S8 finished 22 December 2026  
**Scope:** from the end of Phase 0 to the MVP release  
**Authority:** this is the **single sequencing document**. Other documents keep the details:

| Question | Source |
|---|---|
| What the API does (paths, DTOs, errors) | `docs/04-API_CONTRACTS.md` |
| How the backend is built (layers, DB model, mapping) | `docs/03-BACKEND_ARCHITECTURE.md` |
| What each screen must contain, acceptance criteria | `docs/02-MVP_IMPLEMENTATION_PLAN.md` (epics, §9 checklists) |
| Product intent, UX direction | `docs/01-PRODUCT_BLUEPRINT.md` |
| Decisions, open questions, contract gaps | `DECISIONS_AND_OPEN_QUESTIONS.md` |

The ordering sections of those documents (`IMPLEMENTATION_ORDER.md`, architecture §19, MVP plan §3 and §15) are superseded by this roadmap. Their checklists remain valid as detail.

---

## 1. Slicing principle

Each slice delivers **one user-visible capability end to end**, so that it works on real persisted data before the next slice starts:

```text
contracts (Zod + tests) → migration → repository/mapper → service → routes
  → API integration tests → web API client → screens → E2E journey
```

Rules:

1. No screens on mock data that wait for a later data layer (MVP plan §3).
2. A slice is not done until its **Definition of Done** (§5) holds.
3. Seed data for a slice's entities is added in that slice.
4. A slice may start only when its **decision gates** (§3) are closed.
5. Deferred capabilities (workflows, providers' inference, sessions, live integrations) never appear as working UI in any slice. There are three exceptions after the MVP: agent executions, limited to ADR-005 and ADR-008 (files only, local installation; one agent of a run may start others that the owner added, so far through the API only), GitHub data on the project page, limited to ADR-006 (read-only, on request), and the import of a task from Jira, limited to ADR-007 (one issue, read-only, on request). (D-017, D-021, D-023, D-026)

## 2. Overview

| Slice | Milestone | Delivers | Depends on | Gates |
|---|---|---|---|---|
| **S0** Foundation | M1 | Repo, shared contracts core, API skeleton, DB tooling, web shell | — | DG-1, DG-2, DG-3 |
| **S1** Projects | M2 | Create/list/view/edit/archive/restore projects | S0 | DG-4 (G-03, G-04, G-07) |
| **S2** Tasks | M2 | Global + project tasks, status, filters | S1 | DG-4 (G-06, G-09, G-10, G-12) |
| **S3** Overview & Project Workspace | M3 | Dashboard and project page on real data | S2 | DG-4 (G-01, G-02, G-13) |
| **S4** AI catalogs | M4 | AI Tools, AI Providers, AI Models | S0 | DG-4 (G-11, G-15) |
| **S5** Knowledge | M5 | Global and project Markdown documents | S1 | — |
| **S6** Agent Profiles | M4 | Configuration profiles with references, duplicate | S1, S4, S5 | DG-4 (G-05, G-08) |
| **S7** Search | M5 | `/search` across all entities, global search UI | S1–S6 | DG-4 (G-14) |
| **S8** Hardening & release | M6 | Real auth, deployment, backups, full QA | S0–S7 | DG-5, DG-6, DG-7 |

```text
S0 ─► S1 ─► S2 ─► S3
 │     ├──────────────► S5 ─┐
 └──► S4 ──────────────────►├─► S6 ─► S7 ─► S8
```

S4 depends only on S0 and can run in parallel with S1–S3 if there is capacity.

**Deviation from the contract §17 order:** Knowledge (S5) comes **before** Agent Profiles (S6). Profiles reference knowledge documents (`knowledgeDocumentIds`, a join table with a foreign key), so the documents table must exist first. This changes only the order of work, not the contract.

## 3. Decision gates

A gate must be closed (decided and recorded in `DECISIONS_AND_OPEN_QUESTIONS.md` or an ADR) before the slices that depend on it start.

| Gate | Decision | Proposed default | Needed by | Status |
|---|---|---|---|---|
| DG-1 | Package manager and workspace layout | pnpm workspaces: `apps/web`, `apps/api`, `packages/contracts`, `packages/database` | S0 | **Accepted 2026-12-13** (D-007) |
| DG-2 | Node.js version and module format | Node 26 LTS, ESM (was Node 22; revised 2026-12-13) | S0 | **Accepted 2026-12-13** (D-007) |
| DG-3 | Test tooling | Vitest (unit, contract, API integration); Playwright (E2E) | S0 | **Accepted 2026-12-13** (D-007) |
| DG-4 | Contract gaps G-01…G-15 | Defaults in DECISIONS §6a | Per slice (see §2) | **Accepted 2026-12-13** (D-008) |
| DG-5 | Authentication adapter | Supabase Auth, verified on the server | S8 (S0 uses a dev adapter) | **Accepted 2026-12-17** (D-012, ADR-002) |
| DG-6 | DB hosting, web/API deployment | Local: the owner's computer only, without sign-in (the earlier default was Supabase Postgres) | S8 (local Postgres before that) | **Accepted 2026-12-22** (D-014, ADR-003) |
| DG-7 | Single-user vs multi-account at launch | Single user; `owner_id` already in schema | S8 | **Accepted 2026-12-17** (D-013, ADR-002) |
| DG-8 | Design reference (`DESIGN_SPEC.md` is missing) | Blueprint §5 (Linear-inspired, neutral, compact, light + dark) | S0 (web shell) | **Accepted 2026-12-13** (D-009) |

**Auth strategy until DG-5:** S0 builds the actor/request-context abstraction and a **development auth adapter**. It is enabled only when `NODE_ENV=development`/`test`, uses a fixed actor from env, and refuses to start in production. Every slice uses the actor from the first endpoint, so real auth in S8 is an adapter swap, not a rewrite. No environment is publicly reachable before S8.

## 4. Slices

Notation: **C** contracts · **DB** database · **API** backend · **WEB** frontend · **T** tests. Checkboxes are the working tracker.

### S0 — Foundation (M1)

Goal: an empty but real system. The shell is navigable, the API answers with documented envelopes, and contracts are tested.

- **Repo**
  - [x] Create the git repository, workspace config (DG-1), Node version pin (DG-2), `.env.example`.
  - [x] ESLint and Stylelint config (no Prettier unless adopted). `lint` and `test` scripts at the root.
  - [x] CI that runs lint and tests on every push. *(As built: on every pull request and every push to `main`.)*
- **C** `packages/contracts`
  - [x] `common/`: `id`, timestamps, `dueDate`, pagination query/meta, `successResponse`, `listResponse`, `errorResponse`, sort order.
  - [x] All domain enums (`ProjectStatus`, `TaskStatus`, `TaskPriority`, `AIToolCategory`, `KnowledgeCategory`) and the error-code list.
  - [x] Vitest tests for all of the above.
- **DB** `packages/database`
  - [x] Prisma setup, local Postgres via docker compose, migration workflow, seed runner skeleton.
- **API** `apps/api`
  - [x] Fastify bootstrap, validated env config, `/api/v1` registration.
  - [x] Request-ID plugin, structured logging without secrets.
  - [x] Central error handler (standard envelope; Zod → `VALIDATION_ERROR`; unknown → `INTERNAL_ERROR`; 404 for unknown routes).
  - [x] Zod ↔ Fastify validation wiring. OpenAPI generation from route schemas.
  - [x] Actor context plus dev auth adapter (see §3). Unauthenticated requests → `401 UNAUTHORIZED`.
  - [x] UUID-format guard helper (ADR-001).
  - [x] Health endpoints (outside `/api/v1`).
- **WEB** `apps/web`
  - [x] Next.js Pages Router, JS, CSS Modules.
  - [x] Design tokens (light/dark), base styles (DG-8).
  - [x] Core components: Button, IconButton, Badge, Input, Textarea, Select, Dialog, ConfirmationDialog, EmptyState, Skeleton, Toast, PageHeader.
  - [x] AppShell, Sidebar (MVP routes only), Topbar, theme switcher.
  - [x] API client: envelopes, error-code handling, request ID surfaced in error UI.
- **T**
  - [x] Contract tests; API tests for 401, 404 unknown route, error envelope; one E2E smoke test that opens the shell.

**Exit:** `install → migrate → dev` works from a clean clone. The shell renders every MVP route as an empty state. The API returns documented envelopes. CI is green.

### S1 — Projects (M2)

- **C** [x] Project DTO, create/update inputs, list query (`status=active|archived|all`, `q`, sort), response schemas, tests (G-16, G-17, issue #18).
- **DB** [x] `projects` table and constraints (architecture §8.1), indexes, seed.
- **API** [x] Repository, mapper, service (archive/restore rules, `ALREADY_ARCHIVED`/`NOT_ARCHIVED`, G-07). Six endpoints (contract §8.1).
- **WEB** [x] Projects list (search, status filter, sort), create/edit form, project detail route, settings, archive/restore with confirmation. Empty, loading and error states.
- **T** [x] Service unit tests. API integration tests (validation, pagination meta, 404 for malformed/unknown IDs, archive/restore idempotency). E2E: *create a project → reload → open it → archive → restore*.

**Exit:** MVP plan Epic 3 acceptance criteria pass.

### S2 — Tasks (M2)

- **C** [x] Task DTO, create/update inputs, status-change input, list query (`projectId` incl. `null`, `status`, `priority`, `q`, `dueBefore`/`dueAfter`, sort), tests.
- **DB** [x] `tasks` table, FK `RESTRICT`, indexes, seed.
- **API** [x] Repository/mapper/service: project must be active (`PROJECT_NOT_FOUND`, `PROJECT_ARCHIVED`), permissive transitions, server-managed `position` (G-12), archive. Six endpoints (contract §8.2).
- **WEB** [x] Global Tasks page (filters, sort, search), task create/edit (side panel or route), inline status/priority, project Tasks tab with the project preselected, archive with confirmation.
- **T** [x] Unit tests (transitions, position). API tests (filters combined, `projectId=null`, archived project rejection). E2E: *create a project task and a global task → change status → filter*.

**Exit:** MVP plan Epic 4 acceptance criteria pass (archive instead of delete).

### S3 — Overview & Project Workspace (M3)

- **C** [x] Overview query (`recentProjectsLimit`, `recentTasksLimit`) and response (G-01, G-02, G-13), tests.
- **API** [x] Overview query service built on the project/task repositories; no new tables.
- **WEB** [x] Overview: metrics linking to filtered lists, tasks by status, recent projects/tasks, My Focus, first-use empty state. Project Workspace overview tab.
- **T** [x] Fixture-based tests that check metrics against persisted data (archived records excluded). E2E: *change a task status → Overview counts change*.

**Exit:** MVP plan Epic 5 acceptance criteria pass. No AI sessions, tokens or costs are shown.

### S4 — AI catalogs: Tools, Providers, Models (M4)

- **C** [x] AI Tool, AI Provider, AI Model DTOs, inputs, list queries (`category`, `isEnabled`, `providerId`, `isPreferred`), tests (G-11, G-15).
- **DB** [x] `ai_tools`, `ai_providers`, `ai_models` tables, partial unique index for the preferred model, seed (common tools, a few providers/models).
- **API** [x] Tools (4 endpoints), Providers (3), Models (4). `PROVIDER_NOT_FOUND`, `INVALID_MODEL_METADATA`, transactional preferred-model switch. *(As built: `INVALID_MODEL_METADATA` is reserved and never sent in v1, G-19.)*
- **WEB** [x] `/tools` registry (category, enabled state). `/models`: providers list, models grouped by provider, model form with prices and currency, preferred toggle. Unknown price is shown as "unknown", not 0.
- **T** [x] API tests: preferred-model exclusivity, null prices, missing provider. E2E: *add a provider → add a model → mark it preferred*.

**Exit:** MVP plan Epic 6 acceptance criteria pass. Nothing implies a live connection.

### S5 — Knowledge (M5)

- **C** [x] Knowledge DTO (derived `scope`), inputs (no `scope` from the client), list query, tests.
- **DB** [x] `knowledge_documents` table, indexes, seed (global and project docs).
- **API** [x] Five endpoints (contract §8.7): project must be active, archive only.
- **WEB** [x] `/knowledge` global hub, project Knowledge tab, Markdown editor, **sanitized** rendering, category filter, archive with confirmation.
- **T** [x] XSS test for rendered Markdown. API scope tests (`projectId` omitted / `null` / ID). E2E: *create a global doc and a project doc → find them in their lists*.

**Exit:** MVP plan Epic 8 acceptance criteria pass (archive instead of delete; search comes in S7).

### S6 — Agent Profiles (M4)

- **C** [x] Agent Profile DTO, inputs, duplicate input, list query (`isEnabled`, `role`), tests (G-05).
- **DB** [x] `agent_profiles`, `agent_profile_projects`, `agent_profile_knowledge_documents`; seed of starter profiles (Architect, Planner, Developer, Code Reviewer, QA Engineer, Researcher).
- **API** [x] Five endpoints (contract §8.6). Reference validation (`INVALID_REFERENCE`, G-08). Arrays replaced as a whole in one transaction. Duplicate with a non-conflicting name.
- **WEB** [x] `/agents` list, profile create/edit (instructions editor, preferred tool/model, capabilities, project/document pickers), enable/disable, duplicate, detail view. Clear "configuration, not a running agent" wording.
- **T** [x] API tests: invalid and archived references, duplicate naming, array replacement. E2E: *create a profile from a template → duplicate it → disable it*.

**Exit:** MVP plan Epic 7 acceptance criteria pass.

### S7 — Search (M5)

- **C** [x] Search query (`q` 2–200, `types`, pagination) and result schema, tests (G-14).
- **DB** [x] Text-search indexes for searchable columns.
- **API** [x] `/search` across the 6 types. Archive and access rules are the same as for reads. Excerpts never contain full instructions or full document bodies.
- **WEB** [x] Global search entry in the Topbar, results grouped by type, keyboard open/close. A command palette is optional and can move post-MVP. *(As built: the dialog only searches; there is no command palette.)*
- **T** [x] API tests: archived records excluded, type filter, excerpt limits. E2E: *search finds a knowledge document and opens it*.

**Exit:** MVP plan Epic 9 acceptance criteria pass (the full command palette is optional).

### S8 — Hardening & release (M6)

- **Auth and security**
  - [x] Real auth adapter (DG-5). `owner_id` semantics (DG-7).
  - [x] CORS allowlist, rate limiting, secure cookies if used. Check that no secrets reach the client bundle.
- **Infrastructure**
  - [x] Local installation (DG-6, ADR-003): `local` auth adapter, production env config, migrations as an update step. Backup/restore procedure.
- **Quality**
  - [x] Full E2E suite (MVP plan §11 journeys and edge cases).
  - [x] Keyboard and focus checks, narrower desktop widths.
  - [x] OpenAPI published and consistent with the routes.
- **Release**
  - [x] Known-limitations doc, deployment instructions, release smoke test (MVP plan §12).

**Exit:** MVP plan §12 release checklist passes in the deployed environment. No UI implies unsupported AI execution.

## 5. Definition of Done (every slice)

- [ ] Shared Zod schemas cover every request and response of the slice, with tests.
- [ ] Migrations are committed. Seed data is repeatable.
- [ ] Endpoints match the contract: paths, status codes, envelopes, error codes.
- [ ] Persistence records are mapped to DTOs. Response mapping is checked against the shared schemas in tests.
- [ ] Every query is scoped by the actor.
- [ ] API integration tests cover the happy path, validation, 404 (unknown and malformed IDs), and business-rule errors.
- [ ] Screens have loading, empty, error and confirmation states and survive a reload/deep link.
- [ ] The slice's E2E journey passes in CI.
- [ ] Any contract change went through contract §15 (document, schemas, backend, frontend, OpenAPI, tests in one change).
- [ ] The decision log is updated if anything was decided along the way.

## 6. Mapping to existing documents

| Slice | MVP plan epics | Architecture §19 phases | `IMPLEMENTATION_ORDER` phases |
|---|---|---|---|
| S0 | 0, 1, 2 (infra part), 10 (CI) | 0, 1 | 1, 2 (common), 3.1–3.2, 4.1 |
| S1 | 2, 3 | 2 | 3.3, 3.5–3.6, 4.3 |
| S2 | 4 | 3 | 3.6, 4.4 |
| S3 | 5 | 4 (Overview) | 3.6, 4.2 |
| S4 | 6 | 4 (registries) | 3.6, 4.5 |
| S5 | 8 | 5 (Knowledge) | 3.6, 4.7 |
| S6 | 7 | 4 (Agent Profiles) | 3.6, 4.6 |
| S7 | 9 | 5 (Search) | 3.6, 4.8 |
| S8 | 10 | 6 | 3.4, 5 |

## 7. After the MVP

In order, and only after S8: execution foundation: worker, queue, one agent CLI adapter (Claude Code first), file access only (architecture Phase 7; D-015, D-016, D-017, ADR-004, ADR-005; built, with its screens under `/runs`, #182, commit on request, #187, D-018, and a suggested commit message, #210, D-022) → orchestrated runs: an agent that starts other agents inside one run (#224, D-026, ADR-008; the worker and the API are built, #231, the screens follow) → workflow templates and session records (MVP plan release 1.1) → GitHub read integration (1.2; its first part, a read-only panel on the project page, was built earlier, #207, D-021, ADR-006; the import of a task from Jira followed it, #205, D-023, ADR-007) → usage/analytics foundation (1.3) → workflow engine (Phase 8). Each one starts with a contract change and an ADR.

Estimates are added after DG-1…DG-3 and DG-6 are closed (MVP plan §3).
