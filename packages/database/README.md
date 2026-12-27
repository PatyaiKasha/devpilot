# @devpilot/database

Persistence tooling for DevPilot: the Prisma schema, committed migrations, the
seed runner and the DB client factory. The model is described in
[`docs/03-BACKEND_ARCHITECTURE.md` §8](../../docs/03-BACKEND_ARCHITECTURE.md);
identifiers follow [ADR-001](../../docs/adr/ADR-001-identifiers.md).

Prisma 7 (`prisma-client-js` generator, `pg` driver adapter). The client is
generated into `generated/client/` (gitignored) on `pnpm install`.

**Override: `effect`.** `@prisma/config` 7.10.1 pins `effect` to exactly
3.20.0, which has a ReDoS advisory (fixed in 3.22.1). `pnpm-workspace.yaml`
overrides it to `>=3.22.1 <4` (issue #81). Remove the override once the Prisma
version in use pins a patched `effect`; `pnpm why -r effect` shows the version
in use.

**Override: `mysql2`.** Prisma 7 depends on `mysql2` 3.24.x, which has a SQL
injection advisory (GHSA-f763-mv98-7rv9, fixed in 3.25.0). DevPilot never
connects to MySQL, but `pnpm-workspace.yaml` overrides it to `>=3.25.0 <4`
(issue #55) so that `pnpm audit` stays clean. Remove it once Prisma depends on a
patched version.

```js
import { createDbClient } from '@devpilot/database';

const db = createDbClient(); // uses DATABASE_URL
```

## What is here

| Path | Contents |
|---|---|
| `prisma/schema.prisma` | Datasource, generator, the conventions every model follows, and the models: `Project` (S1, issue #19), `Task` (S2, issue #24), `AiTool`, `AiProvider`, `AiModel` (S4, issue #33), `KnowledgeDocument` (S5, issue #40), `AgentProfile`, `AgentProfileProject`, `AgentProfileKnowledgeDocument` (S6, issue #45), `AgentExecution`, `ExecutionEvent` (post-MVP, issue #164), `AgentExecutionAgent` (issue #229). |
| `prisma/migrations/` | Committed migrations. CHECK constraints are hand-written at the end of the generated SQL. |
| `prisma.config.js` | Prisma CLI config: schema and migrations paths, seed command, `DIRECT_URL` → `DATABASE_URL`. Loads the root `.env` if present. |
| `src/client.js` | `createDbClient({ connectionString?, log? })` |
| `src/seed/` | `runSeeds(db, seeds, { ownerId })`, the seed registry and the seeds, in run order: `projects.js` (4 sample projects, one archived), `tasks.js` (11 sample tasks over every status, global and project tasks, one archived), `ai-tools.js` (7 sample tools, one per category, one disabled), `ai-models.js` (3 providers, 3 models; seeded as `ai-providers` then `ai-models`), `knowledge.js` (10 sample documents, one per category, global and project documents, one archived; seeded as `knowledge-documents`), `agent-profiles.js` (the 6 starter profiles: Architect, Planner, Developer, Code Reviewer, QA Engineer, Researcher; one disabled; references to sample tools, models, active projects and non-archived documents) |
| `src/search.js` | `SEARCH_INDEXES`: per search type (contract §8.9) the table, the GIN index and the `to_tsvector` expression it indexes, and the partial-index predicate; `SEARCH_TEXT_CONFIG` (`simple`) |
| `src/testing.js` | `@devpilot/database/testing`: `resetTestDatabase()`, `assertTestDatabaseUrl()`, `getTestDatabaseUrl()` |
| `../../compose.yaml` | PostgreSQL 17 for local development; creates `devpilot` and `devpilot_test` |

## Workflow

```bash
pnpm db:up                                              # from the repo root
pnpm --filter @devpilot/database migrate:dev --name add_projects   # change schema → new migration
pnpm --filter @devpilot/database migrate:deploy         # apply committed migrations (CI, production)
pnpm --filter @devpilot/database migrate:status
pnpm --filter @devpilot/database seed                   # repeatable
pnpm --filter @devpilot/database db:reset:test          # wipe devpilot_test and migrate
```

The `devpilot_test` database is created by `docker/postgres/init/` only when the
volume is first initialized. If your volume predates it, run
`docker compose exec postgres createdb -U devpilot devpilot_test`. Never run
`docker compose down -v`: the volume also holds the real data of a local
installation (`devpilot_production`, see `docs/05-LOCAL_INSTALLATION.md`).

## Rules

- Every schema change is a committed migration; never change a schema by hand.
- IDs: `String @id @default(uuid()) @db.Uuid`. Tables and columns are snake_case (`@@map`/`@map`).
- Enum-like columns are `VARCHAR` with `CHECK` constraints written in the migration SQL, listing exactly the values from `@devpilot/contracts`. No Prisma enums.
- Relations toward user content use `onDelete: Restrict`. One exception: `agent_executions.task_id` is `SET NULL`, because an execution outlives its deleted task (D-025).
- Prisma records never leave the persistence layer: mappers produce contract DTOs (§8.5). `@devpilot/contracts` never depends on this package (checked by `test/boundaries.test.js`).
- Seeds are `{ name, run(db, { ownerId }) }` modules in `src/seed/`: repeatable (upsert by fixed UUIDs; a re-run never overwrites records edited since), starter/reference records only, never real secrets.
- Seeded records belong to `SEED_OWNER_ID`, else `DEV_AUTH_ACTOR_ID` (the development actor, so the API shows them). The seed refuses to run without a UUID owner.
- `tech_stack` and `labels` are `NOT NULL` through a CHECK constraint: Prisma maps `String[]` to a nullable column, and a CHECK keeps `migrate dev` free of drift.
- `knowledge_documents` stores no `scope`: the DTO mapper derives it from `project_id` (`null` → `global`). `content` is Markdown source, stored as-is (the 100,000-character limit is in `@devpilot/contracts`; rendering sanitizes it). `tags` is `NOT NULL` through a CHECK like `labels`.
- `agent_profiles` are configurations, never running agents: no status, archive or execution columns. `projectIds` and `knowledgeDocumentIds` are the join tables `agent_profile_projects` and `agent_profile_knowledge_documents` (primary key on both IDs): their rows go with the profile (`CASCADE`), and the referenced project or document cannot be deleted (`RESTRICT`). Archiving a referenced record keeps the row (G-08). The tables keep no order: the API defines the order of the ID arrays.
- `capabilities` is `NOT NULL` the same way (on `ai_models` and `agent_profiles`). Model prices are `NUMERIC(14,6)` (`Decimal` in Prisma): `null` means unknown, never zero. Sample models leave prices and `context_window` null: the seed never invents pricing.
- At most one preferred model per owner: a partial unique index declared in the schema (`@@unique(..., where: ...)`, preview feature `partialIndexes`), so `migrate dev` stays free of drift. No sample model is preferred, so a re-seed never collides with the user's choice.
- `tasks.due_date` is a `DATE` (`@db.Date`): Prisma reads and writes it as UTC midnight, so convert with `YYYY-MM-DD` + `T00:00:00.000Z`, never through local time.
- Tests that seed or delete the sample records (fixed IDs) live in `test/seed-database.test.js` only: test files run in parallel, and tasks and knowledge documents reference projects (models reference providers, agent profiles reference tools, models, projects and documents) through RESTRICT foreign keys.
- Search (S7, issue #50): one GIN index per search type on a weighted `to_tsvector('simple', …)` expression (title field `A`, other fields `B`, knowledge `content` `C`), created by hand-written SQL in the `add_search_indexes` migration. Prisma does not manage expression indexes, so they cause no drift. PostgreSQL uses one only when the query repeats its expression exactly: build the match from `SEARCH_INDEXES[type].vector` (and add its `predicate`: archived projects, tasks and documents are not indexed). `simple` means whole-word or prefix (`:*`) matching without stemming, in any language. Agent profile `instructions` are not indexed. Changing an expression needs a new migration that drops and recreates the index; `test/search-indexes.test.js` checks the migration and the plans.
- `agent_executions` (contract §7.8, ADR-005) is both the record of a run and the queue. CHECK constraints tie the status to `failure_*`, `started_at`, `finished_at` and `cancel_requested_at`, so a status change must write them in the same statement. One active execution per owner: a partial unique index on "started and not finished", which equals `starting` or `running`. Write the condition of a partial index as a Prisma object, not `raw("status IN (…)")`: PostgreSQL stores that text differently, and `migrate dev` then reports drift every time. `input_snapshot` can hold private instructions and is never returned by the API. No executions are seeded. The `commit_*` columns hold the commit that the owner asked for (D-018); `changes_tree` is set only when one is possible. `commit_suggestion` is a message that a model wrote for it (D-022). `agent_execution_agents` holds the profiles that the main agent may start (ADR-008), in the order of the request; nothing creates such rows until the worker can start them.
- Test resets refuse any database whose name does not end in `_test`.

## Tests

```bash
pnpm --filter @devpilot/database test
```

Integration tests use `TEST_DATABASE_URL`, else `DATABASE_URL`. Without either
they are skipped locally; in CI a missing URL fails the run.
