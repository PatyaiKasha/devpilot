# Decisions, Assumptions & Open Questions

This document distinguishes explicit user decisions from proposed defaults. Do not silently promote assumptions into product requirements.

**Last updated:** 13 December 2026 (Phase 0: specification alignment)

## 1. Confirmed decisions

| ID | Decision | Consequence |
|---|---|---|
| D-001 | `API_CONTRACTS.md` is the authoritative API source of truth. | Backend architecture, shared schemas, frontend DTO usage and OpenAPI must align to it. |
| D-002 | No implementation during the handoff step; organize existing work for handoff to other agents. | Superseded by D-006 for Phase 0 documentation work. |
| D-003 | The product is an AI-first development workspace/control plane, not an IDE replacement. | Integrations complement existing IDEs and agents. |
| D-004 | MVP must be useful without live agent orchestration. | Keep agent profiles and AI catalogs as configuration/reference features only. |
| D-005 | **Identifiers:** API IDs are opaque non-empty strings; storage uses server-generated UUIDs; no prefixes. See `docs/adr/ADR-001-identifiers.md`. | `idSchema = z.string().trim().min(1)`. A malformed ID gets the same 404/reference error as an unknown one. Prisma uses `@db.Uuid`. |
| D-006 | Phase 0 (specification alignment) is authorized and was performed on 13 December 2026. | Architecture and MVP plan now conform to the contract (§8). Code implementation still needs separate authorization. |
| D-007 | **Tooling (13 December 2026):** pnpm workspaces (`apps/web`, `apps/api`, `packages/contracts`, `packages/database`); Node.js **26 LTS** (revised 13 December 2026 from 22, which reaches end-of-life in April 2027); ESM; Vitest for unit/contract/API tests; Playwright for E2E. | Closes ROADMAP gates DG-1…DG-3 and questions 8–9 below. S0 may start once implementation is authorized. |
| D-008 | **Contract gaps (13 December 2026):** G-01…G-15 accepted with the proposed defaults (issue #1). | Added to `04-API_CONTRACTS.md` v1.0.2 §19. Closes ROADMAP gate DG-4. |
| D-009 | **Design reference (13 December 2026):** Product Blueprint §5 is the design baseline (Linear-inspired, neutral, compact, light and dark themes); `DESIGN_SPEC.md` is not required (issue #2). | Closes ROADMAP gate DG-8; unblocks #13 (web design tokens). |
| D-010 | **Contract gaps found in S1 (14 December 2026):** G-16 (empty or blank nullable text → `null`) and G-17 (Project `instructions` ≤ 20,000, URLs ≤ 2,048, list `q` trimmed ≤ 200, empty `q` = absent) accepted by the owner (issue #18). | Added to `04-API_CONTRACTS.md` v1.0.3 §19; implemented in `packages/contracts`. |
| D-011 | **Contract gap found in S4 (16 December 2026):** G-18 (AI Model prices ≤ 99,999,999.999999 with at most 6 decimal places, `contextWindow` ≤ 2,147,483,647, matching `NUMERIC(14,6)` and `INTEGER`) accepted by the owner (issue #32). | Added to `04-API_CONTRACTS.md` v1.0.4 §19; implemented in `packages/contracts`. |
| D-012 | **Authentication adapter (17 December 2026):** Supabase Auth. The web app sends the access token as `Authorization: Bearer`, and the API verifies the JWT locally against the project JWKS (`iss`, `aud`, `exp`, UUID `sub`). See `docs/adr/ADR-002-authentication.md` (issue #3). | Closes ROADMAP gate DG-5. Production uses only the `supabase` adapter, and the development adapter stays limited to development and test. Implemented in S8 (#54). Amended by D-014 for local hosting. |
| D-013 | **Single user at launch (17 December 2026):** one account, signup disabled in Supabase, and no signup or account screens. `owner_id` holds the Supabase user ID (JWT `sub`), with no workspace table. Every query keeps its owner scope, so another subject's records are `404` (issue #5, ADR-002). | Closes ROADMAP gate DG-7 and questions 1–2 in §6. No schema change. |
| D-014 | **Local hosting (22 December 2026):** DevPilot runs only on the owner's computer, on loopback addresses, without sign-in: local PostgreSQL container, API and web as production builds. A new `local` auth adapter (one fixed actor) is allowed in production only when the API listens on a loopback address, and it checks `Host` and `Origin`. See `docs/adr/ADR-003-hosting.md` (issue #4). | Closes ROADMAP gate DG-6 and questions 3–4 in §6. Amends D-012: an API reachable from other machines still uses only the `supabase` adapter. Unblocks #56; backups (#57) are required before real data. |
| D-015 | **Agent execution access (23 December 2026):** DevPilot starts the vendor's official, unmodified CLI on the owner's computer, and the CLI uses its own subscription sign-in; DevPilot never handles vendor credentials. Adapter order: Claude Code, Codex, Antigravity (after a reliability test). Cursor and Devin stay catalog entries; an API key adapter may come later. The execution foundation moves ahead of releases 1.1–1.3. See `docs/adr/ADR-004-agent-execution-access.md` (issue #158). | Changes the order in ROADMAP §7. No feature yet: D-004 and the MVP boundary stay, and implementation starts with a contract change. Valid only for the local, single-user installation (D-013, D-014). |
| D-016 | **First version of agent executions (23 December 2026):** the agent reads and edits files of one project and runs no commands; a project gets a `localPath`; a run needs a clean Git working tree, and DevPilot never commits or reverts; a PostgreSQL queue, one run at a time; a separate worker; polling instead of SSE. See `docs/adr/ADR-005-agent-executions.md` (issue #162, E-00…E-08). Addition of the same day: files with keys and passwords are closed to the agent (issue #170). | Replaces Redis + BullMQ and SSE in architecture Phase 7. Contract v1.1.0 §21 and shared schemas; endpoints, worker and screens follow as separate issues. |
| D-017 | **Agent executions in the web application (23 December 2026):** deferred capabilities (workflows, provider inference, sessions, live integrations) never appear as working features; agent executions are the one exception: after the MVP, limited to ADR-005 (files only, local installation). The screens call them "Runs", under `/runs` (issue #182). | Changes the MVP boundary for executions only. Rule 5 in ROADMAP §1, `README.md`, `CLAUDE.md` and `AGENT_HANDOFF.md` say the same. |
| D-018 | **Commit on request (23 December 2026):** DevPilot commits the changes of a run only when the owner asks for it on the page of that run. It never pushes or reverts. Every finished run with changes, all of them or nothing, without files that Git ignores, with the owner as the author; no button when the changes were not shown in full. See the addition in `docs/adr/ADR-005-agent-executions.md` (issue #187). | Amends D-016 ("DevPilot never commits"). Contract v1.5.0. The worker makes the commit and starts no program of the project. |
| D-019 | **Choosing a local folder (24 December 2026):** the owner browses to the folder of a project in a dialog of DevPilot, not in the file dialog of the desktop. The API lists names of folders inside `PROJECT_ROOTS` only: no files, no hidden folders, nothing outside (issue #192). | Contract v1.6.0, `GET /project-folders`, read-only. The check when a project is saved stays. |
| D-020 | **State of the worker (24 December 2026):** the application says when the worker is not running. The API reads `pg_locks` for the lock that a running worker holds and never tries to take it: no heartbeat, no table. A stopped worker blocks nothing: runs can still be started, `/health/ready` does not change, and `pnpm local:status` reports it without a failing exit code (issue #196). | Contract v1.7.0, `GET /executions/worker`, read-only. It shows that a worker is connected, not that it makes progress. |
| D-021 | **GitHub on the project page (24 December 2026):** the first live integration, an exception to D-017 limited to ADR-006, and before #189 and #205. A project with an address on `github.com` shows its open pull requests, open issues and latest commits. Read-only, on request, nothing stored; an optional read-only token in the env file of the API (`DEVPILOT_GITHUB_TOKEN`). See `docs/adr/ADR-006-github-read-access.md` (issue #207). | Amends D-017 and the order in ROADMAP §7. Contract v1.8.0, `GET /projects/:projectId/github`. |
| D-022 | **Suggested commit message (24 December 2026):** after a run whose changes can be committed, a second, short call of Claude Code without tools writes a commit message from the diff. By itself, once, with a small model set in the worker; in English, in the style of the last commits. The diff without ignored files, the request, the title of the task and the last commit subjects go to the vendor. The owner edits and confirms the message; nothing is committed by itself. See the addition in `docs/adr/ADR-005-agent-executions.md` (issue #210). | Adds to D-018. Contract v1.9.0, `commit.suggestion`. Uses a little of the plan limit, also for runs that are never committed. |
| D-023 | **Import of a task from Jira (26 December 2026):** the second live integration, an exception to D-017 limited to ADR-007. The owner enters the key or link of one Jira Cloud issue, and it fills in the form of a new task; nothing is saved until the owner saves it. Read-only, no synchronization. An API token with scopes and the other settings stay in the env file of the API (`DEVPILOT_JIRA_*`). See `docs/adr/ADR-007-jira-task-import.md` (issue #205). | Amends D-017. Contract v1.10.0: `GET /tasks/jira-import` and the task field `jiraUrl` (migration). |
| D-024 | **Repeated import from Jira (26 December 2026):** saving a second task from the same Jira issue asks first: open the existing task, create another one, or go back to the form. A second import stays allowed. See the addition in `docs/adr/ADR-007-jira-task-import.md` (issue #214). | Adds to D-023, where it was a warning only. Web application only: no change of the contract, the API or the database. |
| D-025 | **Deleting a task (26 December 2026):** a task can be deleted for good, next to Archive and after a confirmation. Its finished runs stay, without the task; an unfinished run blocks the deletion. Archived tasks stay out of reach in the application (issue #216). | Replaces "Task deletion: Archive only" (contract §17) for tasks; projects and documents stay archive only. Contract v1.11.0: `DELETE /tasks/:taskId`, `TASK_IN_USE`. Migration: `agent_executions.task_id` is `SET NULL`. |
| D-026 | **Orchestrated runs (27 December 2026):** an agent can start other agents inside one run. The owner adds 1 to 6 enabled profiles to a run, each one "can edit" or "read only"; the orchestrator decides which to use and when, and cannot change files itself. 30 minutes by default, 60 at most, at most 10 starts of agents; no questions during a run; one diff and one commit. See `docs/adr/ADR-008-orchestrated-runs.md` (issue #224, O-01…O-08) and the probe `docs/research/claude-code-orchestrator.md` (issue #225). | Amends D-016 (a run of one agent) and D-017. Not built yet: the contract, database, API, worker and screens follow, each in its own issue. |

## 2. Technical constraints/preferences

These are captured from the user's established development preferences and should be respected when proposing implementation:
- JavaScript only; do not introduce TypeScript or TSX.
- React functional components and hooks.
- Next.js Pages Router context; do not mix in App Router-only APIs.
- CSS Modules only; no styled-components.
- Use kebab-case for new file/folder names.
- Preserve existing ESLint and Stylelint configuration.
- Do not add Prettier unless the target repository already uses it.

No target repository exists yet: as of 13 December 2026 the working folder contains only this handoff package. Package manager, module format, Node version and scripts must be chosen when the repository is created (see §6).

## 3. API contract baseline

Use `docs/04-API_CONTRACTS.md` for exact definitions. Key enum values include:

- Project status: `active`, `archived`
- Task status: `todo`, `in_progress`, `in_review`, `done`, `cancelled`
- Task priority: `low`, `medium`, `high`, `urgent`

The contract uses a single error vocabulary and `page`/`pageSize` search pagination. API payloads use camelCase; database naming uses snake_case, with explicit mapping (`03-BACKEND_ARCHITECTURE.md` §8.5).

## 4. Document drift: findings and resolution

The original handoff drift table had two errors. It attributed the old conventions to the architecture document, but most of them came from the **old v0 API contract inside `docs/archive/contracts-package-early-draft.zip`**. Its ID column was also inverted: the current contract says *opaque string IDs*, not UUID. The corrected picture:

| Topic | Authoritative contract (v1.0.1) | Where drift was | Resolution |
|---|---|---|---|
| IDs | Opaque string | v0 contract, draft package (`uuid()`), architecture and MVP plan (UUID PKs) | D-005 / ADR-001: opaque in API, UUID in storage |
| Task status | `todo`, `in_progress`, `in_review`, `done`, `cancelled` | v0 contract and draft package (`backlog`, `in-progress`, `in-review`); architecture DB (`blocked`); MVP plan and Blueprint (`backlog`) | Architecture §8 and MVP plan §6 updated; Blueprint annotated |
| Task priority | `low`, `medium`, `high`, `urgent` | v0 contract, draft package, MVP plan, Blueprint (`none`) | Same as above |
| Project status | `active`, `archived` + `archivedAt` | Architecture (`on-hold`, `completed`, `is_archived`); MVP plan (`planning`, `paused`, ...); draft package | Architecture §6.1 and §8 updated; MVP plan §6 updated |
| Error codes | `UNAUTHORIZED`, `FORBIDDEN`, ... | v0 contract (`AUTHENTICATION_REQUIRED`, `ACCESS_DENIED`); architecture detail code `REQUIRED`, extra `503` | Architecture §7.5 now references contract §10 |
| Search pagination | `page`, `pageSize`; types `projects`, `tasks`, ... (plural) | v0 contract and draft package (`limit`, singular types, `description`) | Applies to the draft package only (Phase 2 rewrite) |
| Query search param | `q` | Architecture and draft package (`search`, `includeArchived`) | Architecture §7.3 updated |
| Endpoint inventory | 35 routes incl. restore, task status, providers, duplicate, knowledge archive | Architecture §7.2 was missing 9 of them | Architecture §7.2 updated |
| AI Providers | Separate catalog + `providerId` FK | Architecture (`provider` free text, no table) | Architecture §6.4, §8 updated |
| Agent Profile shape | `role` required, `preferredToolId`, `capabilities`, `projectIds`, `knowledgeDocumentIds`, `isEnabled` | Architecture (`configuration`, `is_archived`); draft package | Architecture §6.5, §8 updated (join tables) |
| Knowledge shape | `category` enum, `tags`, `content`, `archivedAt` | Architecture (no category/tags); draft package (`contentMarkdown`, `isArchived`) | Architecture §6.6, §8 updated |
| Hard delete | None in v1 (archive only) | Blueprint and MVP plan ("delete") | MVP plan updated; Blueprint annotated |

**Early contracts package draft:** it diverges from the contract in almost every schema, so it is **superseded**. Rewrite `packages/contracts` from `04-API_CONTRACTS.md` in Phase 2 instead of patching it. Only its folder layout and `type: module` are reusable.

## 5. Proposed defaults — not yet user-confirmed

The documents now use these contract defaults as **working assumptions**. They are still not confirmed product decisions:
- archive/restore rather than hard delete for selected resources;
- AI Providers as a separate catalog;
- Agent Profile associations to projects and knowledge documents (implemented as join tables);
- support for global tasks (`projectId = null`);
- one preferred model association;
- permissive task status transitions;
- every record scoped by `owner_id` (confirmed by D-013: the auth subject);
- no project-name uniqueness;
- ~~selected authentication approach/provider~~: resolved by D-012 (Supabase Auth);
- ~~database host and deployment platform~~: resolved by D-014 (local, on the owner's computer);
- knowledge document version history (currently: none);
- first external provider/integration.

## 6. Questions to settle before implementation

1. ~~Single user or multiple accounts at launch~~: resolved by D-013 (single user, `owner_id` = auth subject).
2. ~~Authentication approach~~: resolved by D-012 (Supabase Auth, ADR-002).
3. ~~Where PostgreSQL is hosted~~: resolved by D-014 (a local container).
4. ~~Where frontend and backend are deployed~~: resolved by D-014 (the owner's computer only).
5. Are global tasks required in the first MVP?
6. Is knowledge document version history required in the MVP?
7. ~~Which first external integration, if any, is in MVP scope?~~: resolved by D-021 (none in the MVP; GitHub, read-only, is the first after it).
8. ~~Package manager and workspace strategy~~: resolved by D-007 (pnpm workspaces).
9. ~~Node.js version and module format~~: resolved by D-007 (Node 26 LTS, ESM).

Questions 8–9 block Phase 1/2. Questions 1–2 block the auth plugin and `owner_id` semantics, but they do not block the contracts package.

## 6a. Contract gaps to close before Phase 2 (contracts package)

> **Resolved (D-008):** all defaults below were accepted and are now `04-API_CONTRACTS.md` v1.0.2 §19. The table is kept for history.

These are not contradictions. The contract is silent on them, so the Zod schemas cannot be written without a choice. Each item has a **proposed default**. Once a default is accepted, add it to `04-API_CONTRACTS.md` as an additive clarification (v1.0.x).

| ID | Gap | Proposed default |
|---|---|---|
| G-01 | Item shape of `recentProjects`, `recentTasks`, `myFocusTasks` in Overview | Full Project / Task DTOs (no new summary DTO) |
| G-02 | `myFocusTasks` deterministic criteria and size | Non-archived tasks with status `todo`/`in_progress`/`in_review`, sorted: overdue first, then priority (`urgent`→`low`), then `dueDate` asc (nulls last), then `updatedAt` desc; size = `recentTasksLimit` |
| G-03 | Default `sortBy`/`sortOrder` per list endpoint | `updatedAt` / `desc` everywhere |
| G-04 | Array limits (`techStack`, `labels`, `tags`, `capabilities`) | Items trimmed, 1–50 chars, unique, max 20 items |
| G-05 | Limits on reference arrays (`projectIds`, `knowledgeDocumentIds`) | Unique, max 50 items |
| G-06 | Archived tasks/knowledge cannot be listed (no filter) and cannot be restored | v1 accepts it: GET by ID still works. Add an `archived` filter and restore endpoints later as an additive change |
| G-07 | PATCH on an archived resource | Rejected with `409 ALREADY_ARCHIVED`; a project must be restored before editing |
| G-08 | Agent profile referencing an archived project/document | New references to archived records → `422 INVALID_REFERENCE`; existing references are kept and returned |
| G-09 | Encoding of `projectId=null` in query strings | Literal string `null` |
| G-10 | `dueBefore`/`dueAfter` semantics | `YYYY-MM-DD`, inclusive |
| G-11 | Boolean query params (`isEnabled`, `isPreferred`) | Only `true`/`false`; anything else → `400 VALIDATION_ERROR` |
| G-12 | `position` assignment on task create | Append: max position in the same scope + 1000 |
| G-13 | `tasksByStatus` with zero counts | Always all 5 statuses, in enum order |
| G-14 | Search result ordering | Relevance, then `updatedAt` desc |
| G-15 | `currency` format | Exactly 3 uppercase letters (`/^[A-Z]{3}$/`); no full ISO 4217 table |

## 7. Decision protocol

When a new agent discovers a contradiction:
1. classify it as product scope, API contract, architecture, implementation detail or open decision;
2. for API shapes/semantics, defer to `04-API_CONTRACTS.md`;
3. do not silently change a confirmed decision;
4. propose a minimal change and list affected documents/schemas/tests;
5. keep unresolved choices visible in this file or an ADR.

## 8. Phase 0 change log (13 December 2026)

| Document | Change |
|---|---|
| `docs/adr/ADR-001-identifiers.md` | New. Identifier decision (D-005). |
| `docs/04-API_CONTRACTS.md` | v1.0 → v1.0.1. Clarification only: ID handling notes in §3 and §5; revision history §19. No semantic change. |
| `docs/03-BACKEND_ARCHITECTURE.md` | v1.0 → v1.1. §2.1 scope; §3 testing; §4 module names (`ai-providers` catalog vs post-MVP adapters, mappers); §6.1–§6.8 domain rules; §7.2 full route inventory; §7.3 query params; §7.5 error codes; new §7.7 identifiers; §8 data model rewritten (owner_id, archived_at, providers, join tables, CHECK enums, DTO mapping §8.5); §19 phases; §22 pointer here. |
| `docs/02-MVP_IMPLEMENTATION_PLAN.md` | v1.0 → v1.1. §2.1 scope; §6 data model now points to architecture §8; epics 4/5/6/8/9 and edge cases: archive not delete, `isEnabled`, no pricing source fields, search types. |
| `docs/01-PRODUCT_BLUEPRINT.md` | Reconciliation note at the top; body unchanged. |
| `DECISIONS_AND_OPEN_QUESTIONS.md` | Corrected drift table; D-005, D-006; contract gaps §6a. |
| `ROADMAP.md` | New. Single sequencing document: vertical slices S0–S8, decision gates DG-1…DG-8. Ordering sections of `IMPLEMENTATION_ORDER.md`, architecture §19 and MVP plan §3 point to it. |

**Phase 0 exit status:** no known contradiction remains between the contract and the architecture or the MVP plan for MVP resources and endpoints. The open items are §6 (infrastructure and product questions) and §6a (contract gaps with proposed defaults).
