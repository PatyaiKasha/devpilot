# Recommended Next Steps

> **Superseded for sequencing by `ROADMAP.md` (vertical slices S0–S8), 13 December 2026.** The phases below remain as a checklist of *what* must be covered. Follow `ROADMAP.md` for *in what order*.

This is the recommended sequence after the planning/handoff stage. It is not authorization to begin implementation without the repository and remaining decisions.

## Phase 0 — Establish a consistent specification

1. Treat `docs/04-API_CONTRACTS.md` as the API authority.
2. Reconcile `docs/03-BACKEND_ARCHITECTURE.md` against it:
   - UUID identifiers;
   - exact enum strings;
   - error codes;
   - pagination shape;
   - request/response naming and DTO mapping.
3. Review `docs/02-MVP_IMPLEMENTATION_PLAN.md` for API/schema scope drift.
4. Resolve only the open decisions that block the first implementation slice.
5. Publish a small ADR/decision log for each material architecture choice.

**Exit criteria:** no unresolved contradiction between API contract and architecture for MVP resources/endpoints.

**Status (13 December 2026):** done. Steps 1–3 and 5 (ADR-001) are complete. Step 4 is in progress: the contract gaps G-01…G-15 in `DECISIONS_AND_OPEN_QUESTIONS.md` §6a need accepted defaults before Phase 2.

## Phase 1 — Repository reconnaissance

Before writing code, inspect the real repository:
- workspace and package manager;
- Node version and module format;
- existing lint/test scripts;
- current Next.js Pages Router setup;
- environment/configuration conventions;
- deployment/runtime constraints.

Do not invent or replace existing configuration based on this handoff alone.

## Phase 2 — Shared contracts package

Once the repo setup is known:
1. ~~Audit the early draft~~. Audit done in Phase 0: the draft is superseded, so write the package from the contract.
2. Create/adjust shared Zod schemas for common primitives, enums, requests and responses.
3. Export stable public schemas from one package entry point.
4. Add Vitest tests for valid/invalid payloads, defaults, nullability and enum coverage.
5. Ensure backend and frontend consume the same schemas rather than duplicate DTO definitions.

**Exit criteria:** contract tests pass and every MVP endpoint's relevant request/response shape is represented.

## Phase 3 — Backend foundation

Suggested order:
1. Fastify app/bootstrap and `/api/v1` routing.
2. Configuration, validation and unified error handling.
3. Database schema and Prisma mapping.
4. Authentication/authorization according to the confirmed deployment model.
5. Domain modules and repository/application-service boundaries.
6. Implement MVP endpoints in dependency order.
7. Integration tests and API/OpenAPI consistency checks.

## Phase 4 — Frontend MVP

Build the core daily workflow:
1. app shell/navigation;
2. Overview;
3. Projects;
4. Tasks;
5. AI Tools / Providers / Models registries;
6. Agent Profiles configuration;
7. Knowledge Hub;
8. Search;
9. loading, empty, error and confirmation states.

Use Pages Router and JavaScript. Keep CSS in CSS Modules.

## Phase 5 — Quality and release

- unit tests for domain/contracts;
- API integration tests;
- frontend component/flow tests;
- auth and access-control tests;
- validation/error-state checks;
- responsive desktop-first QA;
- environment/deployment smoke tests;
- verify persisted data survives refresh and re-login.

## Post-MVP

Only after a reliable MVP:
- provider adapters and real model calls;
- agent execution lifecycle;
- workflow engine;
- background jobs/worker and queue if needed;
- execution sessions and event streaming;
- IDE/GitHub integrations;
- human approval and audit trail.
