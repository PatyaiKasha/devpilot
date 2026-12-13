# @devpilot/contracts

The machine-readable DevPilot API contract: shared [Zod](https://zod.dev) schemas used by both `apps/api` (request validation, response serialization, OpenAPI) and `apps/web` (API client). Semantics live in [`docs/04-API_CONTRACTS.md`](../../docs/04-API_CONTRACTS.md); this package must match it.

```js
import { idSchema, paginationQuerySchema, listResponseSchema, ERROR_CODES, TASK_STATUSES } from '@devpilot/contracts';
```

## What is here (S0, issue #8)

| Module | Contents |
|---|---|
| `common/id.schema.js` | `idSchema`: opaque non-empty string (ADR-001; no format check) |
| `common/timestamp.schema.js` | `dateTimeSchema` (ISO 8601 UTC, `Z`), `dateOnlySchema` (`YYYY-MM-DD`, real calendar date) |
| `common/query.schema.js` | Strict query parsing: `queryIntSchema`, `queryBooleanSchema` (G-11), `queryNullableIdSchema` (G-09), `sortQueryShape()` (G-03) |
| `common/pagination.schema.js` | `paginationQueryShape`/`paginationQuerySchema` (defaults 1/20, max 100), `paginationMetaSchema`, `buildPaginationMeta()` |
| `common/api-response.schema.js` | `successResponseSchema(data)`, `listResponseSchema(item)` |
| `common/error.schema.js` | `ERROR_CODES`, `ERROR_HTTP_STATUS`, `errorCodeSchema`, `errorResponseSchema` |
| `common/enums.schema.js` | Domain enums as frozen constants + Zod enums; `deriveKnowledgeScope()` |

Resource schemas (projects, tasks, ...) are added by their slices (S1–S7).

## Rules

- JavaScript ESM, no TypeScript. Export Zod schemas and constants only: no Prisma models, no secrets.
- Objects are **strict** (`z.strictObject`): unknown request fields and leaked response fields (e.g. `ownerId`) are rejected.
- Query values are parsed strictly; invalid values fail validation instead of being coerced (contract §4).
- Any change here is a contract change: follow contract §15 (document, schemas, backend, frontend, OpenAPI, tests together).

## Tests

```bash
pnpm --filter @devpilot/contracts test
```
