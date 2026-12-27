# DevPilot --- Backend Architecture

**Document:** `BACKEND_ARCHITECTURE.md`\
**Version:** 1.1\
**Status:** Proposed architecture baseline --- aligned with
`API_CONTRACTS.md` v1.0.1 on 13 December 2026\
**Scope:** MVP foundation + extensible post-MVP architecture\
**Related documents:** `MVP_IMPLEMENTATION_PLAN.md`, `API_CONTRACTS.md`
(authoritative for all API-level details), `adr/ADR-001-identifiers.md`,
`adr/ADR-002-authentication.md`, `adr/ADR-003-hosting.md`.
`DESIGN_SPEC.md` is referenced by earlier drafts but is not part of the
handoff package

------------------------------------------------------------------------

## 1. Purpose

This document defines the backend architecture for DevPilot, a personal
AI development workspace.

It is intended to be an implementation reference for developers and AI
coding agents. It defines:

-   application boundaries and runtime processes;
-   backend modules and their responsibilities;
-   layering and dependency rules;
-   REST API conventions;
-   initial database model;
-   validation, errors, authentication, and authorization;
-   background job architecture;
-   future AI execution and workflow lifecycle;
-   testing, observability, deployment, and implementation phases.

This is an architecture baseline, not a requirement to build every
future capability in the MVP. Features marked **Post-MVP** must not be
represented in the UI as operational until their integrations are
implemented and tested.

## 2. Product and technical constraints

### 2.1 Product context

DevPilot helps one developer organize software projects, tasks, AI
tools, model references, reusable agent profiles, and development
knowledge.

The MVP must support:

1.  Create, edit, archive, restore, and view projects.
2.  Create, edit, prioritize, filter, and complete tasks.
3.  Display overview data from persisted records.
4.  Maintain AI tool, AI provider, and AI model registries.
5.  Create and manage reusable agent profiles as configuration records.
6.  Store global and project-specific knowledge documents.
7.  Search core records.
8.  Persist data across reloads and sessions.

### 2.2 Explicit MVP non-goals

> After the MVP, agent executions were added, limited to ADR-005 (D-017),
> a read-only GitHub panel, limited to ADR-006 (D-021), and the import of a
> task from a Jira issue, limited to ADR-007 (D-023). An orchestrator that
> starts other agents inside a run is accepted but not built yet (ADR-008, D-026).

The MVP does **not** execute autonomous agents or workflows. It does not
control Cursor, Windsurf, Claude Code, or other IDEs. It does not scrape
IDE telemetry or claim to know the state of external tools without an
implemented integration.

The following are Post-MVP:

-   AI provider calls initiated by DevPilot;
-   agent execution and tool invocation;
-   workflow orchestration;
-   background execution of long-running AI tasks;
-   live IDE sessions and IDE control;
-   GitHub synchronization beyond storing a repository URL;
-   advanced usage/cost attribution;
-   multi-user collaboration and enterprise permissions.

The architecture should leave clear extension points for these
capabilities without implementing speculative infrastructure now.

### 2.3 Engineering constraints

-   JavaScript only; do not introduce TypeScript or TSX.
-   Frontend uses Next.js Pages Router, React function components, and
    CSS Modules.
-   Backend is a separate Node.js application.
-   Use kebab-case for new files and directories.
-   Respect the repository's existing ESLint and Stylelint
    configuration.
-   Do not introduce Prettier unless the repository explicitly adopts
    it.
-   Keep secrets and provider credentials on the server.
-   Do not expose database credentials or privileged Supabase keys to
    the browser.

## 3. Architecture decisions

  -----------------------------------------------------------------------
  Area                    Recommended decision    Notes
  ----------------------- ----------------------- -----------------------
  Frontend                Next.js Pages Router    Separate deployable
                                                  application

  Backend runtime         Node.js                 Independent from
                                                  Next.js runtime

  HTTP framework          Fastify                 Lightweight,
                                                  schema-friendly API
                                                  server

  Language                JavaScript              CommonJS or ESM
                                                  according to repository
                                                  setup; prefer ESM for a
                                                  new backend

  API style               REST, versioned under   OpenAPI documentation
                          `/api/v1`               generated from route
                                                  schemas

  Database                PostgreSQL              Supabase-hosted
                                                  PostgreSQL is a
                                                  practical MVP option

  ORM / migrations        Prisma                  Recommended for
                                                  approachable schema and
                                                  migration workflow;
                                                  Drizzle is a valid
                                                  alternative, but do not
                                                  use both

  Validation              Zod at application      Validate incoming data
                          boundaries              and environment
                                                  configuration

  Queue                   None required for MVP   Add Redis + BullMQ when
                                                  real background
                                                  execution is introduced

  Realtime                None required for MVP   Add SSE for execution
                                                  progress; WebSocket
                                                  only if bidirectional
                                                  realtime is required

  Authentication          Single-user protected   Choose implementation
                          access                  based on deployment;
                                                  never expose an
                                                  unprotected public
                                                  instance

  Testing                 Vitest, plus API        Proposed; confirm
                          integration tests       against repository
                                                  conventions

  Deployment              Web and API             Worker becomes a third
                          independently           process when needed
                          deployable              
  -----------------------------------------------------------------------

### 3.1 Why a modular monolith

Start with one backend application containing clearly separated domain
modules. Do not split Projects, Tasks, Agents, or Knowledge into
separate microservices.

A modular monolith provides:

-   straightforward local development and deployment;
-   simple database transactions;
-   fewer operational dependencies;
-   explicit module boundaries;
-   the option to extract a module later if a real scaling or ownership
    need appears.

The Worker is a separate runtime process only when asynchronous
execution is introduced. It can reuse application modules and
infrastructure adapters without duplicating business rules.

### 3.2 Runtime topology

**MVP:**

``` text
Browser
   |
   v
Next.js Web App
   |
   | HTTPS / REST
   v
Fastify API
   |
   v
Application Services
   |
   v
Repositories
   |
   v
PostgreSQL
```

**Post-MVP with background execution** (original sketch; ADR-005 uses a
PostgreSQL table instead of Redis + BullMQ, polling instead of SSE, and
the vendor's local CLI):

``` text
Browser
   |
   v
Next.js Web App
   |
   | REST
   v
Fastify API ---------------------> PostgreSQL
   |                                  ^
   | enqueue job                      | persist state/results
   v                                  |
Redis + BullMQ                        |
   |                                  |
   v                                  |
Worker -------------------------------+
   |
   +---- AI Provider Adapters
   |
   +---- Tool / Integration Adapters

Browser <----- SSE execution events ----- API
```

The API remains responsible for authentication, request validation,
authorization, and creating execution records. Workers perform
long-running operations and must not depend on a browser connection
remaining open.

## 4. Repository structure

Recommended monorepo structure:

``` text
devpilot/
├── apps/
│   ├── web/                         # Next.js Pages Router frontend
│   ├── api/                         # Fastify HTTP API
│   └── worker/                      # Post-MVP background worker
│
├── packages/
│   ├── contracts/                   # Shared API schemas and DTO contracts
│   ├── database/                    # Prisma schema, migrations, DB client
│   ├── domain/                      # Shared domain constants/rules if needed
│   ├── ai-provider-adapters/        # Post-MVP inference adapters (not the MVP
│   │                                #   `ai-providers` catalog module)
│   └── integrations/                # Post-MVP external tool adapters
│
├── docs/
│   ├── BACKEND_ARCHITECTURE.md
│   ├── MVP_IMPLEMENTATION_PLAN.md
│   └── API_CONTRACTS.md
│
├── infrastructure/
│   ├── docker/
│   └── deployment/
│
├── .env.example
├── package.json
└── README.md
```

If the project starts in a single repository without workspace tooling,
keep the same logical boundaries and introduce workspaces only when they
provide practical value. Do not create empty packages just to match this
diagram.

### 4.1 Backend application structure

``` text
apps/api/
├── src/
│   ├── app.js                        # Fastify instance and plugin registration
│   ├── server.js                     # Process entry point and graceful shutdown
│   ├── config/
│   │   └── env.js                    # Validated environment configuration
│   ├── plugins/
│   │   ├── database-plugin.js
│   │   ├── auth-plugin.js
│   │   ├── error-handler-plugin.js
│   │   └── request-context-plugin.js
│   ├── modules/
│   │   ├── projects/
│   │   │   ├── project.routes.js
│   │   │   ├── project.controller.js
│   │   │   ├── project.service.js
│   │   │   ├── project.repository.js
│   │   │   ├── project.schema.js     # Route wiring only; imports Zod schemas
│   │   │   │                         #   from @devpilot/contracts
│   │   │   ├── project.mapper.js     # Persistence record → contract DTO (§8.5)
│   │   │   └── project.errors.js
│   │   ├── tasks/
│   │   ├── ai-tools/
│   │   ├── ai-providers/              # MVP catalog module
│   │   ├── ai-models/
│   │   ├── agent-profiles/
│   │   ├── knowledge/
│   │   ├── search/
│   │   └── overview/
│   ├── common/
│   │   ├── errors/
│   │   ├── pagination/
│   │   ├── validation/
│   │   └── utils/
│   └── routes/
│       └── index.js                  # API version registration
├── test/
│   ├── integration/
│   └── fixtures/
└── package.json
```

Use singular domain names consistently. A module owns its routes,
request schemas, application logic, persistence adapter, and
module-specific errors.

### 4.2 Worker structure (post-MVP, issue #176)

``` text
apps/worker/
├── src/
│   ├── worker.js        # Process entry point and graceful shutdown
│   ├── run-worker.js    # The loop: lock, recovery, one execution at a time
│   ├── config.js        # Validated environment configuration
│   ├── execution/       # Queue, lifecycle of one execution, commit on request, worker lock
│   ├── agent/           # Claude Code adapter: flags, checks, events, prompt
│   └── system/          # Git, processes, child environment, logging
└── test/                # With a fake CLI: no subscription needed
```

It reuses the project folder rules and the local owner of the API through
`@devpilot/api/shared`.

## 5. Layering and dependency rules

Each backend module follows these logical layers:

### 5.1 HTTP / presentation layer

Responsibilities:

-   define HTTP routes and methods;
-   parse path, query, and body input;
-   authenticate the request;
-   call the appropriate application service;
-   map application results to HTTP responses.

Must not contain database queries or business rules.

### 5.2 Application layer

Responsibilities:

-   implement use cases;
-   coordinate domain rules and repositories;
-   manage transaction boundaries;
-   call external ports through interfaces/adapters;
-   return application-level results.

Examples:

-   `create-project`;
-   `update-project`;
-   `list-projects`;
-   `create-task`;
-   `complete-task`;
-   `create-knowledge-document`.

### 5.3 Domain layer

Responsibilities:

-   define domain concepts and allowed states;
-   enforce business invariants;
-   define status and priority values;
-   define pure calculations and transition rules.

Keep this layer independent of Fastify, Prisma, Redis, and provider
SDKs.

### 5.4 Infrastructure layer

Responsibilities:

-   database client and repository implementations;
-   authentication provider adapters;
-   external APIs;
-   queue clients;
-   logging and telemetry integrations.

Infrastructure implements capabilities required by application/domain
code; it must not become the owner of business policy.

### 5.5 Dependency direction

``` text
Routes / Controllers
        |
        v
Application Services
        |
        v
Domain Rules

Application Services
        |
        v
Repository / Adapter Interfaces
        ^
        |
Infrastructure Implementations
```

Practical rule: controllers may call services; services may call
repositories; repositories may use Prisma. A controller must never
import Prisma directly.

## 6. Domain modules

### 6.1 Projects

Owns:

-   project creation and updates;
-   project status and archive state;
-   project metadata and repository URL;
-   project-level settings;
-   project ownership boundary.

Initial use cases:

-   `createProject(input, actor)`
-   `getProjectById(projectId, actor)`
-   `listProjects(filters, actor)`
-   `updateProject(projectId, input, actor)`
-   `archiveProject(projectId, actor)`
-   `restoreProject(projectId, actor)`

Rules:

-   project name is required and trimmed;
-   `status` is `active` or `archived` and changes only through
    archive/restore; general PATCH cannot change it;
-   archived projects are excluded from default lists (`status=active`
    is the default filter);
-   archive does not cascade to tasks or knowledge; related records stay
    persisted;
-   new tasks/documents cannot be created under an archived project
    (`422 PROJECT_ARCHIVED`);
-   repeating archive/restore returns `409 ALREADY_ARCHIVED` /
    `409 NOT_ARCHIVED` without rewriting timestamps;
-   no hard delete in v1;
-   IDs are opaque strings in the API and UUIDs in storage (ADR-001).

### 6.2 Tasks

Owns:

-   task CRUD;
-   project association;
-   status, priority, due date, and ordering;
-   task filtering and sorting.

Initial use cases:

-   `createTask(input, actor)`
-   `getTaskById(taskId, actor)`
-   `listTasks(filters, actor)`
-   `updateTask(taskId, input, actor)`
-   `changeTaskStatus(taskId, status, actor)`
-   `archiveTask(taskId, actor)`
-   `deleteTask(taskId, actor)`

Rules:

-   task title is required (1--200 chars, trimmed);
-   a task may be global (`projectId = null`) or belong to one project
    (contract default, pending product confirmation);
-   if a task references a project, that project must exist, be
    accessible (`404 PROJECT_NOT_FOUND`), and be active
    (`422 PROJECT_ARCHIVED`);
-   status (`todo`, `in_progress`, `in_review`, `done`, `cancelled`) and
    priority (`low`, `medium`, `high`, `urgent`) come from
    `packages/contracts`; defaults are `todo` and `medium`;
-   status changes only through `PATCH /tasks/:taskId/status`; the
    initial transition policy is permissive between non-archived states
    (`422 INVALID_STATUS_TRANSITION` reserved for stricter rules);
-   `position` is server-managed;
-   changing status updates `updatedAt`;
-   archive, or delete for good (D-025): refused with `409 TASK_IN_USE`
    while an execution of the task is unfinished; finished ones stay;
-   use a transaction when a use case modifies multiple related records.

### 6.3 AI Tools

MVP registry only. Stores information about tools the user uses or wants
to track. DTO and validation: `API_CONTRACTS.md` §7.3.

Fields: `name` (1–100), `description`, `websiteUrl` (HTTP(S)),
`category` (`AIToolCategory` enum: `ide`, `coding_assistant`,
`agent_platform`, `terminal`, `research`, `design`, `other`), `notes`,
`isEnabled`.

`isEnabled` is a registry preference, not a connection state. Do not
imply that a registry entry is a working integration. A separate
integration module and verified adapter are required for live
connectivity. No API keys or secrets are stored here. No delete in v1.

### 6.4 AI Providers and AI Models

MVP catalog/reference data. DTOs: `API_CONTRACTS.md` §7.4–§7.5.

**Providers** are a separate catalog (`name`, `websiteUrl`, `notes`).
A provider is not a connection or credential record. Providers cannot be
deleted in v1 because models reference them.

**Models** reference a provider through `providerId` (required). Fields:
`name`, `modelKey`, `description`, `capabilities` (string tags),
`contextWindow`, `inputPricePerMillion`, `outputPricePerMillion`,
`currency` (ISO 4217, default `USD`), `notes`, `isPreferred`.

Rules:

-   a missing or inaccessible provider returns `404 PROVIDER_NOT_FOUND`;
-   field rules return `400 VALIDATION_ERROR`; `422 INVALID_MODEL_METADATA`
    is reserved for cross-field rules, none in v1 (contract G-19);
-   a null price means unknown, never zero;
-   prices and capabilities are user-maintained metadata. Do not invent
    current pricing or claim live synchronization;
-   at most one preferred model per workspace. Setting `isPreferred: true`
    clears the previous preferred model in the same transaction (backed by
    a partial unique index, §8.3).

### 6.5 Agent Profiles

MVP configuration records, not executable agents. DTO:
`API_CONTRACTS.md` §7.6.

A profile stores:

-   `name`, `description`;
-   `role` (required) and `instructions` (required);
-   `preferredToolId` and `preferredModelId` (nullable references);
-   `capabilities` (string tags);
-   `projectIds` and `knowledgeDocumentIds` (reference arrays, replaced as
    a whole on PATCH);
-   `isEnabled`.

Use cases: create, get, list, update, **duplicate**. Duplicate creates a
new record, copies the references that are still valid, and generates a
non-conflicting copy name when none is supplied. It never starts an
agent.

All references must exist and be accessible (`422 INVALID_REFERENCE`
otherwise). An enabled profile is selectable configuration. It must not
show a run or execution status: runs are records of their own
(`agent_executions`, §8.1). Profiles have no archive or delete in v1.

### 6.6 Knowledge

Owns global and project-scoped Markdown documents. DTO:
`API_CONTRACTS.md` §7.7.

Initial use cases:

-   create document;
-   update document;
-   get document;
-   list documents (all, global only via `projectId=null`, or one
    project);
-   archive document (no hard delete in v1);
-   search document title/content.

Rules:

-   `scope` is derived from `projectId` (`global` when null). It is never
    stored or accepted from the client;
-   `category` is the `KnowledgeCategory` enum; `tags` is a string array;
-   a project document must reference an accessible, **active** project
    (`422 PROJECT_ARCHIVED` for an archived one);
-   store Markdown source as text (max 100,000 chars);
-   sanitize rendered output in the frontend;
-   archived documents are excluded from default lists and search;
-   optimistic concurrency is deferred (`API_CONTRACTS.md` §12).

### 6.7 Overview

Read-only aggregation module. Response shape: `API_CONTRACTS.md` §8.8.

It composes data from Projects and Tasks:

-   `metrics.activeProjectCount` covers non-archived projects;
-   `metrics.openTaskCount` covers non-archived tasks that are not `done`
    or `cancelled`;
-   `metrics.completedTaskCount` covers non-archived `done` tasks;
-   `tasksByStatus` has one entry per `TaskStatus` value, counts of
    non-archived tasks;
-   `recentProjects` and `recentTasks` are sorted by `updatedAt` desc, with
    limits from the query (default 5, max 10);
-   `myFocusTasks` uses documented deterministic criteria (see open
    contract gaps in `DECISIONS_AND_OPEN_QUESTIONS.md`).

Overview must not duplicate or own project/task data. It calls
repositories or query services and returns a purpose-built response. No
AI sessions, token usage, costs, or agent activity.

### 6.8 Search

MVP search uses PostgreSQL text search or simple indexed matching across
supported entities. Contract: `API_CONTRACTS.md` §8.9.

Searchable types (`types` query values): `projects`, `tasks`,
`knowledge`, `ai-tools`, `ai-models`, `agent-profiles`.

Each result has `type`, `id`, `title`, nullable `excerpt`, frontend
`url`, and `updatedAt`. Results are paginated with `page`/`pageSize`.
`q` is 2–200 characters after trimming. Enforce the same access and
archive-visibility rules as normal reads. Never return secrets, full
agent instructions, or entire document bodies as excerpts.

## 7. API conventions

### 7.1 Base path

All endpoints are versioned:

``` text
/api/v1
```

### 7.2 Resource endpoints

The authoritative inventory with request/response details is
`API_CONTRACTS.md` §8. This table mirrors it for orientation; if they
differ, the contract wins.

  Method   Endpoint                                Purpose
  -------- --------------------------------------- -----------------------------
  GET      `/projects`                             List projects
  POST     `/projects`                             Create project
  GET      `/projects/:projectId`                  Get project
  PATCH    `/projects/:projectId`                  Update project
  POST     `/projects/:projectId/archive`          Archive project
  POST     `/projects/:projectId/restore`          Restore project
  GET      `/tasks`                                List tasks
  POST     `/tasks`                                Create task
  GET      `/tasks/:taskId`                        Get task
  PATCH    `/tasks/:taskId`                        Update task (not status)
  PATCH    `/tasks/:taskId/status`                 Change task status
  POST     `/tasks/:taskId/archive`                Archive task
  DELETE   `/tasks/:taskId`                        Delete task
  GET      `/ai-tools`                             List AI tools
  POST     `/ai-tools`                             Create AI tool
  GET      `/ai-tools/:toolId`                     Get AI tool
  PATCH    `/ai-tools/:toolId`                     Update AI tool
  GET      `/ai-providers`                         List AI providers
  POST     `/ai-providers`                         Create AI provider
  PATCH    `/ai-providers/:providerId`             Update AI provider
  GET      `/ai-models`                            List AI models
  POST     `/ai-models`                            Create AI model
  GET      `/ai-models/:modelId`                   Get AI model
  PATCH    `/ai-models/:modelId`                   Update AI model
  GET      `/agent-profiles`                       List agent profiles
  POST     `/agent-profiles`                       Create agent profile
  GET      `/agent-profiles/:profileId`            Get agent profile
  PATCH    `/agent-profiles/:profileId`            Update agent profile
  POST     `/agent-profiles/:profileId/duplicate`  Duplicate agent profile
  GET      `/knowledge`                            List knowledge documents
  POST     `/knowledge`                            Create knowledge document
  GET      `/knowledge/:documentId`                Get knowledge document
  PATCH    `/knowledge/:documentId`                Update knowledge document
  POST     `/knowledge/:documentId/archive`        Archive knowledge document
  GET      `/overview`                             Get dashboard summary
  GET      `/search`                               Search supported records

The only hard-delete endpoint is `DELETE /tasks/:taskId` (D-025).

### 7.3 Query conventions

Follow `API_CONTRACTS.md` §4:

-   `page`: 1-based page number, default 1;
-   `pageSize`: default 20, max 100;
-   `sortBy`: allowlisted field per endpoint;
-   `sortOrder`: `asc` or `desc`;
-   `q`: optional search term, trimmed (required for `/search`);
-   resource-specific enum filters such as `status`, `priority`,
    `category`, `isEnabled`, and reference filters such as `projectId`.
    `projectId=null` (literal) selects global records where the contract
    documents it.

Invalid pagination or filter values return `400 VALIDATION_ERROR`; they
are not silently coerced. Do not pass arbitrary ORM field names from the
client into database queries.

Example:

``` http
GET /api/v1/tasks?page=1&pageSize=20&status=in_progress&sortBy=updatedAt&sortOrder=desc
```

Example paginated response:

``` json
{
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 0,
    "totalPages": 0
  }
}
```

### 7.4 Mutation conventions

-   Use `POST` to create resources.
-   Use `PATCH` for partial updates.
-   Use explicit action endpoints for meaningful state transitions such
    as archive or restore.
-   Return the persisted resource after successful create/update.
-   Use `201 Created` for successful creation.
-   Use `204 No Content` only when there is no useful response body.

### 7.5 Error response format

Use one consistent shape:

``` json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields.",
    "details": [
      {
        "field": "name",
        "code": "too_small",
        "message": "Name is required."
      }
    ],
    "requestId": "req_example"
  }
}
```

Do not expose stack traces, SQL, provider secrets, or internal
infrastructure details in production responses.

Suggested HTTP mapping:

  HTTP   Meaning
  ------ -----------------------------------------------------------
  400    Invalid request syntax or validation failure
  401    Missing or invalid authentication
  403    Authenticated but not allowed
  404    Resource not found or not visible to actor
  409    Conflict with current resource state
  422    Semantically invalid operation, if distinguished from 400
  429    Rate limit exceeded
  500    Unexpected internal error

The stable `error.code` vocabulary is defined in `API_CONTRACTS.md`
§10 (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`,
`RESOURCE_NOT_FOUND`, ...). Do not introduce other codes without a
contract change. `503` is not part of the v1 business API; it may be
used only by health/readiness endpoints (§15.3).

### 7.6 API contract ownership

Request schemas, response DTOs, and shared enums should have one source
of truth. Prefer shared Zod schemas in `packages/contracts` when both
frontend and backend need them. Do not share database models or Prisma
types with the browser.

Generate OpenAPI documentation from route schemas where practical. The
API contract must describe actual implemented behavior, not planned
future behavior.

### 7.7 Identifiers

See `adr/ADR-001-identifiers.md`. Storage uses server-generated UUIDs.
The API treats IDs as opaque non-empty strings. The backend checks UUID
well-formedness before querying, and maps malformed IDs to the same
404/reference error as unknown IDs, never to 400 or a leaked database
error.

## 8. Initial database model

Aligned with `API_CONTRACTS.md` §7 (DTOs) and ADR-001 (identifiers).

General rules:

-   PostgreSQL with `UUID` primary keys generated by the server (ADR-001).
    The API exposes IDs as opaque strings.
-   Database naming is `snake_case`. API payloads are `camelCase`. Mapping
    is explicit in repositories/mappers (§8.5). Prisma models are never
    returned to clients.
-   Every mutable table has `created_at` and `updated_at` (`TIMESTAMPTZ`,
    UTC).
-   Lifecycle is represented by `archived_at TIMESTAMPTZ NULL`, not an
    `is_archived` flag.
-   Every business table has `owner_id` (contract §11 and §16 default:
    scope every record to the actor/workspace). Its exact source (auth
    subject or workspace ID) depends on the open authentication decision.
    The column exists from the first migration either way.
-   Enum-like columns are `VARCHAR` with `CHECK` constraints that list
    exactly the contract enum values. The values come from
    `packages/contracts`.
-   String arrays (`tech_stack`, `labels`, `tags`, `capabilities`) are
    `TEXT[]` (Prisma `String[]`), default `'{}'`.

The schema below is a logical model. Exact Prisma syntax and migration
details are implementation tasks.

### 8.1 Tables

#### `projects`

  Column           Type           Notes
  ---------------- -------------- ---------------------------------------------
  id               UUID           Primary key
  owner_id         UUID/TEXT      Actor/workspace scope
  name             VARCHAR(100)   Required, trimmed
  description      TEXT           Nullable, max 2,000 (validated)
  status           VARCHAR(16)    `active` \| `archived`; default `active`
  tech_stack       TEXT[]         Default `{}`
  repository_url   TEXT           Nullable, HTTP(S), max 2,048 (validated)
  local_path       TEXT           Nullable, folder for agent executions (contract §7.8)
  instructions     TEXT           Nullable, max 20,000 (validated)
  created_at       TIMESTAMPTZ    Required
  updated_at       TIMESTAMPTZ    Required
  archived_at      TIMESTAMPTZ    Nullable; set together with `status`

Constraint: `(status = 'archived') = (archived_at IS NOT NULL)`.

#### `tasks`

  Column        Type               Notes
  ------------- ------------------ ------------------------------------------------
  id            UUID               Primary key
  owner_id      UUID/TEXT          Actor/workspace scope
  project_id    UUID               Nullable FK → projects (`RESTRICT`); null = global
  title         VARCHAR(200)       Required, trimmed
  description   TEXT               Nullable, max 10,000 (validated)
  status        VARCHAR(16)        `todo` \| `in_progress` \| `in_review` \| `done` \| `cancelled`; default `todo`
  priority      VARCHAR(16)        `low` \| `medium` \| `high` \| `urgent`; default `medium`
  due_date      DATE               Nullable, date-only
  labels        TEXT[]             Default `{}`
  position      DOUBLE PRECISION   Server-managed ordering value
  created_at    TIMESTAMPTZ        Required
  updated_at    TIMESTAMPTZ        Required
  archived_at   TIMESTAMPTZ        Nullable

#### `ai_tools`

  Column        Type           Notes
  ------------- -------------- -------------------------------------------
  id            UUID           Primary key
  owner_id      UUID/TEXT      Actor/workspace scope
  name          VARCHAR(100)   Required
  description   TEXT           Nullable, max 1,000 (validated)
  website_url   TEXT           Nullable, HTTP(S)
  category      VARCHAR(32)    Required, `AIToolCategory` value
  notes         TEXT           Nullable, max 5,000 (validated)
  is_enabled    BOOLEAN        Default true; registry preference only
  created_at    TIMESTAMPTZ    Required
  updated_at    TIMESTAMPTZ    Required

#### `ai_providers`

  Column        Type           Notes
  ------------- -------------- ----------------------------
  id            UUID           Primary key
  owner_id      UUID/TEXT      Actor/workspace scope
  name          VARCHAR(100)   Required
  website_url   TEXT           Nullable, HTTP(S)
  notes         TEXT           Nullable, max 2,000
  created_at    TIMESTAMPTZ    Required
  updated_at    TIMESTAMPTZ    Required

#### `ai_models`

  Column                     Type            Notes
  -------------------------- --------------- -------------------------------------
  id                         UUID            Primary key
  owner_id                   UUID/TEXT       Actor/workspace scope
  provider_id                UUID            Required FK → ai_providers (`RESTRICT`)
  name                       VARCHAR(120)    Required
  model_key                  VARCHAR(120)    Nullable
  description                TEXT            Nullable, max 2,000
  capabilities               TEXT[]          Default `{}`
  context_window             INTEGER         Nullable, > 0
  input_price_per_million    NUMERIC(14,6)   Nullable, ≥ 0; null = unknown
  output_price_per_million   NUMERIC(14,6)   Nullable, ≥ 0; null = unknown
  currency                   CHAR(3)         ISO 4217, default `USD`
  notes                      TEXT            Nullable, max 5,000
  is_preferred               BOOLEAN         Default false
  created_at                 TIMESTAMPTZ     Required
  updated_at                 TIMESTAMPTZ     Required

#### `agent_profiles`

  Column               Type           Notes
  -------------------- -------------- -----------------------------------------
  id                   UUID           Primary key
  owner_id             UUID/TEXT      Actor/workspace scope
  name                 VARCHAR(100)   Required
  description          TEXT           Nullable, max 1,000
  role                 VARCHAR(80)    Required
  instructions         TEXT           Required, 1–20,000
  preferred_tool_id    UUID           Nullable FK → ai_tools (`RESTRICT`)
  preferred_model_id   UUID           Nullable FK → ai_models (`RESTRICT`)
  capabilities         TEXT[]         Default `{}`
  is_enabled           BOOLEAN        Default true; configuration only
  created_at           TIMESTAMPTZ    Required
  updated_at           TIMESTAMPTZ    Required

#### `agent_profile_projects`

  Column             Type   Notes
  ------------------ ------ ------------------------------------------
  agent_profile_id   UUID   FK → agent_profiles (`CASCADE`)
  project_id         UUID   FK → projects (`RESTRICT`)

Primary key `(agent_profile_id, project_id)`. Backs `projectIds`.

#### `agent_profile_knowledge_documents`

  Column                  Type   Notes
  ----------------------- ------ ------------------------------------------
  agent_profile_id        UUID   FK → agent_profiles (`CASCADE`)
  knowledge_document_id   UUID   FK → knowledge_documents (`RESTRICT`)

Primary key `(agent_profile_id, knowledge_document_id)`. Backs
`knowledgeDocumentIds`. Join tables are used instead of `UUID[]`
columns so that references keep foreign-key integrity. PATCH replaces
the full set in one transaction.

#### `knowledge_documents`

  Column        Type           Notes
  ------------- -------------- ---------------------------------------------
  id            UUID           Primary key
  owner_id      UUID/TEXT      Actor/workspace scope
  project_id    UUID           Nullable FK → projects (`RESTRICT`); null = global
  title         VARCHAR(200)   Required
  category      VARCHAR(32)    Required, `KnowledgeCategory` value
  content       TEXT           Required Markdown source, max 100,000
  tags          TEXT[]         Default `{}`
  created_at    TIMESTAMPTZ    Required
  updated_at    TIMESTAMPTZ    Required
  archived_at   TIMESTAMPTZ    Nullable

`scope` is not stored. It is derived from `project_id` in the DTO
mapper.

#### `agent_executions` (post-MVP, ADR-005)

  Column                Type           Notes
  --------------------- -------------- --------------------------------------------------
  id                    UUID           Primary key
  owner_id              UUID/TEXT      Actor/workspace scope
  agent_profile_id      UUID           FK → agent_profiles (`RESTRICT`)
  agent_profile_name    VARCHAR(100)   Copy made at creation
  project_id            UUID           FK → projects (`RESTRICT`)
  project_name          VARCHAR(100)   Copy made at creation
  task_id               UUID           Nullable FK → tasks (`SET NULL`)
  adapter               VARCHAR(32)    `claude_code`
  model                 TEXT           Nullable, reported by the CLI
  status                VARCHAR(16)    `ExecutionStatus` value; default `queued`
  prompt                TEXT           Required, max 20,000 (validated)
  timeout_seconds       INTEGER        60–3,600; default 900
  input_snapshot        JSONB          What the agent received; never returned by the API
  base_commit           VARCHAR(64)    Nullable, the commit the run started from
  result                TEXT           Nullable, max 100,000 (validated)
  changed_files         JSONB          Array of `{ path, change, ignored }`; default `[]`
  diff                  TEXT           Default empty, max 500,000 (validated)
  diff_truncated        BOOLEAN        Default false
  failure_code          VARCHAR(32)    Nullable, `ExecutionFailureCode` value
  failure_message       VARCHAR(500)   Nullable
  retry_at              TIMESTAMPTZ    Nullable, only for `plan_limit_reached`
  cancel_requested_at   TIMESTAMPTZ    Nullable; required when `cancelled`
  changes_tree          VARCHAR(64)    Nullable, Git tree of the changes; set only when they can be committed
  commit_state          VARCHAR(16)    Nullable; `requested` \| `committed` \| `failed`
  commit_message        TEXT           Nullable, max 10,000 (validated)
  commit_hash           VARCHAR(64)    Nullable; while `requested`, the commit about to be made
  commit_failure_code   VARCHAR(32)    Nullable, `ExecutionCommitFailureCode` value
  commit_failure_message VARCHAR(500)  Nullable
  commit_requested_at   TIMESTAMPTZ    Nullable
  commit_finished_at    TIMESTAMPTZ    Nullable
  commit_suggestion     TEXT           Nullable, max 10,000 (validated); written by a model
  suggestion_pending    BOOLEAN        Default false; true while the worker waits for it
  started_at            TIMESTAMPTZ    Nullable; null while `queued`
  finished_at           TIMESTAMPTZ    Nullable; set exactly when the status is final
  created_at            TIMESTAMPTZ    Required
  updated_at            TIMESTAMPTZ    Required

The table is also the queue: the worker takes the oldest `queued` row.
The API creates rows, reads them and handles cancel requests; it locks the
row (`FOR UPDATE`) before a cancel, and the worker must do the same before
it changes a status. `input_snapshot` is `{ version, profile, project,
knowledgeDocuments, task }`, written by the API at creation. With added
agents (ADR-008) `version` is 2 instead of 1 and `agents` holds the profile
and documents of each, so a worker that does not know them refuses the run.
The API also stores commit requests (`commit_*`), and the worker answers
them between runs. It writes `commit_hash` before the branch moves: after a
crash the next worker looks for that commit and does not make a second one.
After a run whose changes can be committed, the worker asks for a commit
message (D-022). `suggestion_pending` can stay true after a crash, so the
API reports it for two minutes after `finished_at` only.

The API tells whether a worker is running (`GET /executions/worker`,
D-020). It looks in `pg_locks` for the lock of the worker and never takes
it. There is no heartbeat.
`CHECK` constraints enforce the lifecycle rules of contract §7.8.

#### `agent_execution_agents` (post-MVP, ADR-008)

  Column               Type           Notes
  -------------------- -------------- --------------------------------------------------
  execution_id         UUID           FK → agent_executions (`CASCADE`)
  position             SMALLINT       0–5, the order of the request
  agent_profile_id     UUID           FK → agent_profiles (`RESTRICT`)
  agent_profile_name   VARCHAR(100)   Copy made at creation
  can_edit             BOOLEAN        Whether this agent may change files

Primary key `(execution_id, position)`; a profile at most once per
execution. `POST /executions` does not accept agents until the worker can
start them (contract §21).

#### `execution_events` (post-MVP, ADR-005)

  Column         Type          Notes
  -------------- ------------- ---------------------------------------------------------------
  execution_id   UUID          FK → agent_executions (`CASCADE`)
  sequence       INTEGER       From 1, ascending
  event_type     VARCHAR(32)   `status_changed` \| `message` \| `tool_used` \| `action_denied` \| `agent_started` \| `agent_finished`
  payload        JSONB         Object with the fields of the type
  created_at     TIMESTAMPTZ   Required

Primary key `(execution_id, sequence)`. File contents, raw CLI output
and the model's thinking are never stored.

**Removed from the earlier draft:** `projects.color`,
`projects.is_archived`, project statuses `on-hold`/`completed`, task
status `blocked`, `ai_models.provider` (free text),
`agent_profiles.configuration`, `agent_profiles.is_archived`, and
`user_settings`. None of these exist in the v1 contract. Re-introducing
any of them requires a contract change first.

### 8.2 Relationships

``` text
projects        1 ---- * tasks                      (nullable: global tasks)
projects        1 ---- * knowledge_documents        (nullable: global docs)
ai_providers    1 ---- * ai_models
ai_tools        1 ---- * agent_profiles             (preferred_tool_id)
ai_models       1 ---- * agent_profiles             (preferred_model_id)
agent_profiles  * ---- * projects                   (agent_profile_projects)
agent_profiles  * ---- * knowledge_documents        (agent_profile_knowledge_documents)
projects        1 ---- * agent_executions
agent_profiles  1 ---- * agent_executions
tasks           1 ---- * agent_executions           (nullable)
agent_executions 1 --- * execution_events
agent_executions * --- * agent_profiles              (agent_execution_agents)
```

No relationship uses `ON DELETE CASCADE` toward user content. Only
tasks have a hard-delete endpoint; their executions stay (`SET NULL`,
D-025). Everywhere else `RESTRICT` protects against accidental deletion
through manual or administrative operations.

### 8.3 Indexes and constraints

Recommended initial indexes (all prefixed with `owner_id` where queries
are actor-scoped):

-   `projects(owner_id, status, updated_at)`;
-   `tasks(owner_id, project_id, status, priority)`;
-   `tasks(owner_id, archived_at, updated_at)`;
-   `tasks(owner_id, due_date)`;
-   `knowledge_documents(owner_id, project_id, archived_at, updated_at)`;
-   `ai_models(owner_id, provider_id)`;
-   partial unique index `ai_models(owner_id) WHERE is_preferred` (at most
    one preferred model);
-   `agent_executions(owner_id, created_at)` for lists and
    `agent_executions(status, created_at)` for the queue;
-   partial unique index `agent_executions(owner_id) WHERE started_at IS
    NOT NULL AND finished_at IS NULL` (one active execution at a time);
-   partial index `agent_executions(owner_id, commit_requested_at)` on open
    commit requests;
-   text search indexes (e.g. `GIN` on `to_tsvector`) for searchable
    title/name/content columns, added in the Search phase;
-   `CHECK` constraints for every enum column and for non-negative
    prices / positive `context_window`.

There is no project-name uniqueness constraint (contract §16 default).

### 8.4 Migrations and seed data

-   All schema changes must be migrations committed to version control.
-   Do not modify production schema manually.
-   Seed only clearly identified starter/reference records.
-   Seed operations must be repeatable and safe to run more than once.
-   Never store real API secrets in seed data.

### 8.5 Persistence-to-DTO mapping

Repositories return persistence records. Mappers produce contract DTOs,
and the mapper output is what is validated against the shared response
schemas in tests.

-   `snake_case` columns map to `camelCase` fields.
-   `UUID` maps to a string ID (ADR-001).
-   `TIMESTAMPTZ` maps to an ISO 8601 UTC string (`toISOString()`).
-   `DATE` (`due_date`) maps to `YYYY-MM-DD`, formatted without any
    local-timezone conversion.
-   `NUMERIC` prices (Prisma `Decimal`) map to a JSON `number` or `null`.
-   Knowledge `scope` is `projectId === null ? 'global' : 'project'`.
-   Agent profile `projectIds` and `knowledgeDocumentIds` are read from
    the join tables.
-   `owner_id` is never included in a DTO.

## 9. Validation and business rules

Validate at the API boundary and enforce important invariants in
application/domain logic.

Validation categories:

1.  Shape validation: required fields, types, lengths, URL formats.
2.  Domain validation: allowed statuses, valid transitions, relationship
    rules.
3.  Authorization: actor may access the requested resource.
4.  Persistence constraints: uniqueness and foreign-key integrity.

Use allowlists for sort fields, status values, and filter values.
Normalize strings by trimming whitespace. Set sensible maximum lengths
and request body limits.

Do not rely only on frontend validation. Client validation improves UX;
backend validation is authoritative.

## 10. Authentication and security

### 10.1 MVP security baseline

DevPilot must not be deployed as a publicly accessible, unauthenticated
personal dashboard.

The strategy is decided in `adr/ADR-002-authentication.md` (D-012,
D-013): Supabase Auth, with the access token sent as
`Authorization: Bearer` and the JWT verified on the server against the
project JWKS. The launch has a single user, and `owner_id` holds the
Supabase user ID. The one exception is a local installation that listens
only on loopback addresses: it runs without sign-in
(`adr/ADR-003-hosting.md`, D-014).

The backend must verify identity on every protected request. Never trust
a user ID supplied in the request body as proof of identity.

### 10.2 Security requirements

-   Keep database credentials, service-role keys, and AI provider keys
    server-side.
-   Use HTTPS in deployed environments.
-   Configure CORS with explicit allowed origins.
-   Validate and limit request bodies.
-   Apply rate limiting to authentication and expensive endpoints.
-   Avoid logging credentials, access tokens, or full sensitive document
    content.
-   Use parameterized database operations through the ORM.
-   Return non-enumerating resource errors where appropriate.
-   Set secure cookie flags if cookie-based sessions are used.
-   Define backup and restore procedures before storing important
    personal data.
-   Keep dependencies patched and review security advisories.

### 10.3 Authorization boundary

Even in a single-user MVP, use an `actor` or request context
abstraction. Application services should receive the authenticated actor
rather than reading identity from arbitrary payload fields.

This keeps ownership checks explicit and makes future multi-user support
possible without rewriting every use case.

## 11. Background jobs and queue strategy

### 11.1 MVP

No Redis or queue is required for synchronous CRUD operations. Avoid
adding infrastructure that has no real job to process.

For short operations, the API can execute the application service and
return the result directly.

### 11.2 Post-MVP: BullMQ

> **Superseded for the first version** by ADR-005 (D-016): the queue is a
> PostgreSQL table with one execution at a time, without automatic
> retries. BullMQ is reconsidered only if DevPilot needs many workers.

Introduce Redis + BullMQ when DevPilot starts supporting long-running
agent runs, workflow executions, indexing, imports, or other
asynchronous jobs.

Candidate queues:

  Queue                   Job examples
  ----------------------- -------------------------------------
  `agent-executions`      Run an agent profile
  `workflow-executions`   Execute a workflow step
  `knowledge-indexing`    Rebuild document search index
  `integration-sync`      Synchronize supported external data

Queue payloads should contain IDs and small metadata, not entire
documents or secrets. Workers should load current state from the
database.

### 11.3 Reliability requirements

-   Jobs must be idempotent where possible.
-   Configure bounded retries with exponential backoff.
-   Define job timeouts.
-   Persist execution state in PostgreSQL; Redis is transport/queue
    infrastructure, not the source of truth.
-   Record failure reason and retry count.
-   Support cancellation where safe.
-   Make duplicate delivery harmless.
-   Use a dead-letter or failed-job inspection strategy.
-   Gracefully shut down workers and stop accepting new jobs before
    process exit.

## 12. Future AI execution architecture

This section defines extension points only. It is not MVP implementation
scope.

Agents run through the vendor's local CLI on the owner's subscription
(D-015, `docs/adr/ADR-004-agent-execution-access.md`). Such a CLI runs its
own agent loop, so it needs an agent adapter (start, events, resume,
cancel) beside the inference interface of §12.1. That adapter is designed
together with the execution contract.

### 12.1 Provider abstraction

The application should call a provider-neutral interface rather than
vendor SDKs directly.

Conceptual interface:

``` js
class AIProviderAdapter {
  async generate(input) {
    throw new Error('Not implemented');
  }

  async stream(input, onEvent) {
    throw new Error('Not implemented');
  }

  async getCapabilities() {
    throw new Error('Not implemented');
  }
}
```

A real implementation should use a documented contract and
typed-by-validation input/output schemas, even though the codebase uses
JavaScript.

Provider adapters are responsible for translating the internal request
format to vendor-specific APIs, normalizing responses, handling provider
errors, and reporting usage when the provider supplies it.

Never assume all providers support the same tools, streaming behavior,
context size, or structured output.

### 12.2 Agent execution lifecycle

Recommended states:

``` text
queued
  |
  v
starting
  |
  v
running
  |--------------------|
  v                    v
completed             failed
  |
  +----> cancelled (when cancellation is accepted)
```

A more precise state machine may include `waiting-for-approval` and
`retrying` when human approval and retry semantics are implemented.

State transitions must be validated centrally. The UI must display only
states persisted by the backend.

### 12.3 Execution records

> Implemented as the `agent_executions` table of §8.1 (ADR-005); the list
> below is the original sketch.

Future `agent_executions` table:

  Field                     Purpose
  ------------------------- -----------------------------------
  id                        Execution ID
  agent_profile_id          Profile snapshot source
  project_id                Optional project context
  status                    Lifecycle state
  input                     Validated input/context reference
  output                    Final normalized output
  error_code                Stable machine-readable error
  error_message             Safe diagnostic message
  provider                  Provider used
  model                     Model used
  started_at                Actual start time
  finished_at               Actual finish time
  created_at / updated_at   Audit timestamps

Consider storing an immutable snapshot of the agent profile and model
configuration used at execution time. Editing a profile later must not
silently change the configuration of an already-running execution.

### 12.4 Execution events

> Implemented as the `execution_events` table of §8.1 (ADR-005); the list
> below is the original sketch.

Future `execution_events` table:

-   `id`;
-   `execution_id`;
-   `sequence`;
-   `event_type`;
-   `payload` (JSONB, schema-validated);
-   `created_at`.

Events may include status changes, step started/completed, tool
requested, tool completed, approval required, and safe error details.

Avoid storing hidden reasoning or private chain-of-thought. Persist
user-visible progress, tool activity summaries, outputs, and operational
diagnostics only.

### 12.5 Human approval and tool safety

Any future agent capable of external side effects must have explicit
capability and permission boundaries.

Examples of side effects:

-   creating or modifying GitHub issues/PRs;
-   writing files;
-   running commands;
-   sending messages;
-   changing external service configuration.

Require user approval for sensitive or destructive actions. Keep an
audit record of approved actions. Never infer permission merely because
a tool is configured on an agent profile.

## 13. Future workflow engine

Workflow execution is Post-MVP. The initial workflow model should be
explicit and deterministic rather than an unrestricted autonomous loop.

### 13.1 Core concepts

-   **Workflow definition:** reusable versioned graph or ordered set of
    steps.
-   **Workflow run:** one execution of a definition.
-   **Workflow step run:** one attempt to execute a step.
-   **Agent execution:** optional AI operation invoked by a step.
-   **Approval:** user decision required before a sensitive action.

### 13.2 Workflow run lifecycle

``` text
draft definition
      |
      v
published definition
      |
      v
workflow run created
      |
      v
queued -> running
             |
             +--> waiting-for-approval
             |
             +--> completed
             |
             +--> failed
             |
             +--> cancelled
```

A run must reference a specific workflow definition version. Editing a
published workflow must not mutate the definition of an existing run.

### 13.3 Step execution

Each step should define:

-   stable step ID;
-   step type;
-   validated configuration;
-   input mapping;
-   timeout;
-   retry policy;
-   approval requirement;
-   output schema.

The engine should persist step state before and after execution. It must
be possible to inspect why a run stopped and which step failed.

### 13.4 Recovery

The engine must be able to resume from persisted state without repeating
completed non-idempotent side effects. Use idempotency keys and explicit
checkpoints. Do not rely on in-memory process state for workflow
correctness.

## 14. Realtime updates

MVP can use ordinary request/response fetching. Do not add realtime
infrastructure until there is a feature that needs it.

The first version of agent executions polls stored events (ADR-005,
D-016). SSE can be added later on the same data.

For future execution progress, prefer Server-Sent Events (SSE) if the
browser only needs to receive server events. Use WebSockets only if
bidirectional low-latency communication is required.

Potential endpoint:

``` http
GET /api/v1/executions/:executionId/events
Accept: text/event-stream
```

SSE requirements:

-   authenticate the connection;
-   authorize access to the execution;
-   send a stable event ID/sequence;
-   support reconnect and replay from the last event ID;
-   send heartbeat events;
-   close connections cleanly;
-   never use the stream as the only persistence mechanism.

## 15. Observability and operational behavior

### 15.1 Logging

Use structured logs with:

-   timestamp;
-   level;
-   service name;
-   request ID;
-   route or operation;
-   duration;
-   safe error code.

Do not log secrets, auth headers, provider API keys, or sensitive
payloads.

### 15.2 Request tracing

Assign a request ID at the API boundary and include it in logs and error
responses. Propagate correlation IDs into jobs when the queue is
introduced.

### 15.3 Health endpoints

Recommended endpoints:

-   `GET /health/live` --- process is alive;
-   `GET /health/ready` --- required dependencies are available.

Do not expose detailed infrastructure diagnostics publicly.

### 15.4 Metrics

Initially track:

-   request count and latency;
-   error rate by route;
-   database connection failures;
-   process restarts.

Post-MVP add queue depth, job duration, retry count, provider latency,
token usage, and execution outcomes where the data is actually
available.

## 16. Testing strategy

### 16.1 Unit tests

Test domain rules and application services without a live HTTP server:

-   project validation;
-   task status transitions;
-   archive behavior;
-   relationship rules;
-   overview calculations;
-   authorization decisions.

### 16.2 Repository/integration tests

Run against a disposable test database or isolated test schema:

-   create/read/update project;
-   create task linked to project;
-   prevent invalid references;
-   archive behavior;
-   knowledge scope behavior;
-   pagination and filtering.

### 16.3 API tests

Verify:

-   request validation;
-   response shape;
-   HTTP status codes;
-   authentication and authorization;
-   consistent error format;
-   pagination;
-   unknown routes;
-   rate limiting where configured.

### 16.4 Worker tests

The worker tests cover two workers at once, timeout, cancellation,
graceful shutdown, and recovery after a crash. There are no automatic retries (ADR-005).

### 16.5 Minimum acceptance journeys

1.  Create a project and retrieve it after a full page reload.
2.  Create a task for that project and see it in the project task list.
3.  Update task status and see Overview aggregates change.
4.  Create a global knowledge document.
5.  Create a project-scoped knowledge document.
6.  Verify one user cannot access records belonging to another user if
    multi-account auth is enabled.
7.  Verify validation errors are presented consistently and do not leak
    internal details.

## 17. Environment configuration

Keep an `.env.example` with names and safe placeholders only.

Potential variables:

``` dotenv
NODE_ENV=development
API_HOST=127.0.0.1
API_PORT=4000
WEB_ORIGIN=http://localhost:3000

DATABASE_URL=
DIRECT_URL=

AUTH_ISSUER_URL=
AUTH_AUDIENCE=

LOG_LEVEL=info

# Post-MVP only
REDIS_URL=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
```

Only include provider keys when the corresponding integration is
implemented. Validate required variables at process startup and fail
fast with a clear, non-secret error.

For Supabase + Prisma, verify the correct connection URL strategy for
the selected runtime and migration workflow. Use a direct connection for
migrations if required by the hosting/provider setup; use a pooled
connection for application traffic where appropriate.

## 18. Deployment and environments

Hosting is decided in `adr/ADR-003-hosting.md` (D-014): production is a
local installation on the owner's computer, on loopback addresses and
without sign-in. The requirements below that concern separate hosts apply
only if DevPilot is deployed to the internet later.

Minimum environments:

-   local development;
-   preview/staging;
-   production.

Deployment requirements:

-   deploy web and API independently;
-   configure exact CORS origins;
-   apply database migrations as a controlled release step;
-   keep secrets in the hosting provider's secret manager;
-   configure health checks;
-   enable database backups;
-   document rollback steps;
-   avoid running migrations automatically from every application
    instance at startup.

When a Worker is introduced, deploy it as a separate process with its
own health and shutdown behavior.

## 19. Implementation roadmap

Build the backend in vertical slices. The first release should support
the real MVP product scope, not speculative AI execution.

> MVP sequencing is maintained in `ROADMAP.md` (slices S0--S8). The
> phase checklists below stay valid as backend detail. Phases 7--8 remain
> the post-MVP outline.

### Phase 0 --- Repository and infrastructure decisions

-   [ ] Inspect existing repository and package manager.
-   [ ] Confirm Node.js version and module system.
-   [ ] Confirm hosting and deployment constraints.
-   [ ] Confirm Supabase/PostgreSQL project and connection strategy.
-   [ ] Choose Prisma or Drizzle; recommendation: Prisma.
-   [ ] Choose authentication strategy.
-   [ ] Record decisions in ADRs.

**Exit criteria:** no unresolved infrastructure decision blocks the
first API slice.

### Phase 1 --- Backend foundation

-   [ ] Create `apps/api`.
-   [ ] Configure Fastify.
-   [ ] Add validated environment configuration.
-   [ ] Add request IDs and structured logging.
-   [ ] Add centralized error handling.
-   [ ] Add database package/client.
-   [ ] Configure migrations.
-   [ ] Add health endpoints.
-   [ ] Add CORS and authentication middleware.
-   [ ] Add API version registration.

**Exit criteria:** API starts locally, connects to the database, rejects
invalid configuration, and passes health/API smoke tests.

### Phase 2 --- Projects vertical slice

-   [ ] Add project schema and migration.
-   [ ] Implement project repository.
-   [ ] Implement project application service.
-   [ ] Implement request/response schemas.
-   [ ] Implement list/create/get/update/archive/restore endpoints.
-   [ ] Add validation and authorization.
-   [ ] Add unit and API integration tests.
-   [ ] Connect frontend Projects screens.

**Exit criteria:** project CRUD works end-to-end with persisted data.

### Phase 3 --- Tasks

-   [ ] Add task schema and migration.
-   [ ] Implement task repository and service.
-   [ ] Add project relationship validation.
-   [ ] Add status and priority rules.
-   [ ] Add list filters, sorting, and pagination.
-   [ ] Add task endpoints and tests.
-   [ ] Connect frontend Tasks screens.

**Exit criteria:** tasks can be created, updated, filtered, and
associated with projects.

### Phase 4 --- Overview and registries

-   [ ] Implement Overview query service.
-   [ ] Add AI Tools registry.
-   [ ] Add AI Providers registry.
-   [ ] Add AI Models registry (preferred-model transaction).
-   [ ] Add Agent Profiles (create/get/list/update/duplicate).
-   [ ] Add indexes and query optimizations based on actual usage.
-   [ ] Connect the corresponding frontend screens.

**Exit criteria:** Overview uses persisted data; registry/profile
records are manageable and clearly non-executable.

### Phase 5 --- Knowledge and search

-   [ ] Add knowledge document schema and migration.
-   [ ] Implement global/project scopes.
-   [ ] Add document CRUD/archive.
-   [ ] Add PostgreSQL-backed search.
-   [ ] Enforce authorization in search results.
-   [ ] Connect Knowledge Hub and global search.

**Exit criteria:** documents persist, respect scope, and are searchable.

### Phase 6 --- MVP hardening and release

-   [ ] Complete API integration tests.
-   [ ] Verify auth and access boundaries.
-   [ ] Review CORS, secrets, and rate limits.
-   [ ] Add backup/restore instructions.
-   [ ] Add production health checks and logs.
-   [ ] Document migration and rollback process.
-   [ ] Run end-to-end acceptance journeys.
-   [ ] Deploy API and web application.

**Exit criteria:** all MVP journeys pass in the deployed environment and
no UI capability falsely implies unsupported AI execution.

### Phase 7 --- Post-MVP execution foundation

Only start after product requirements and provider/tool permissions are
defined:

Decided in ADR-005 (D-016): files only, no commands; a PostgreSQL queue
instead of Redis + BullMQ; polling instead of SSE; no approval questions
in the first version.

-   [x] Add the PostgreSQL queue: one execution at a time.
-   [x] Add Worker runtime and graceful shutdown.
-   [x] Add execution and event persistence.
-   [x] Implement one agent CLI adapter: Claude Code (ADR-004).
-   [x] Implement one narrowly scoped agent execution.
-   [x] Add cancellation and time limits.
-   [x] Add progress through stored events and polling (API and worker; no
    screens yet).
-   [x] Pass the security review of ADR-005 before use on real projects
    (`docs/research/worker-security-review.md`).
-   [x] Commit the changes of a run when the owner asks for it (D-018).
-   [x] Suggest a commit message from the changes of a run (D-022).
-   [ ] Add operational metrics and audit events.

### Phase 8 --- Workflow engine

-   [ ] Define versioned workflow schema.
-   [ ] Implement workflow definition CRUD.
-   [ ] Implement deterministic step runner.
-   [ ] Persist workflow and step state.
-   [ ] Add idempotency and recovery.
-   [ ] Add approval steps.
-   [ ] Add UI for run inspection.
-   [ ] Add integration and failure-recovery tests.

## 20. Definition of Done

A backend feature is complete only when:

-   request and response contracts are documented;
-   input is validated server-side;
-   authorization is enforced;
-   business rules live outside controllers;
-   database changes are migrated and committed;
-   errors follow the shared response format;
-   unit/integration tests cover critical behavior;
-   logs contain useful correlation information without secrets;
-   frontend can consume the endpoint without accessing persistence
    directly;
-   unsupported or unimplemented behavior is not presented as
    functional.

## 21. Architecture risks and mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Building workflow/agent             Keep execution and workflow engine
  infrastructure too early            Post-MVP

  Frontend coupled to ORM/database    Expose REST contracts and keep
                                      repositories server-side

  Vendor lock-in to one AI provider   Add provider adapters only when
                                      real execution begins

  Redis added without a real async    Defer queue until a background job
  use case                            is required

  Unprotected personal dashboard      Require authentication before
                                      public deployment

  UI implies integrations are live    Distinguish registry/configuration
                                      from connected/operational
                                      integration

  Inconsistent API response shapes    Centralize contracts and error
                                      handling

  Destructive project deletion        Prefer archive and explicit
                                      retention rules

  Duplicate worker side effects       Idempotency keys, persisted state,
                                      and bounded retries

  Stale or invented model metadata    Store source/update timestamps when
                                      metadata is externally maintained
  -----------------------------------------------------------------------

## 22. Open decisions

The maintained list of open decisions and contract gaps is
`DECISIONS_AND_OPEN_QUESTIONS.md`. The list below is kept for
history.

Resolve these before production implementation:

1.  Is the first deployment strictly private/single-user, or should
    account ownership be implemented from day one?
2.  Will authentication use Supabase Auth or another identity provider?
3.  ~~Is Supabase the selected PostgreSQL host?~~ No: a local container
    (D-014).
4.  ~~Which deployment platform will host the Fastify API?~~ None: it runs
    on the owner's computer (D-014).
5.  Does the initial task model allow global tasks, or must every task
    belong to a project?
6.  Should knowledge documents support version history in the first
    release?
7.  Which AI provider and first tool integration, if any, should be
    implemented after the MVP?

Do not block the Projects/Tasks vertical slice on decisions that do not
affect it. Record assumptions and revisit them before the relevant
phase.

------------------------------------------------------------------------

## Final recommendation

Implement DevPilot as a **JavaScript modular monolith with a separate
Fastify API**, PostgreSQL persistence, and a clean
repository/service/domain boundary. Keep the frontend as a separate
Next.js Pages Router application.

For the MVP, build Projects, Tasks, Overview, registries, Agent Profiles
as configuration, Knowledge, and Search. Do not add Redis, Worker
processes, provider SDKs, or a workflow engine until a real asynchronous
execution feature is approved.

This gives DevPilot a maintainable backend foundation without turning
the MVP into an infrastructure project.
