# @devpilot/api

The DevPilot HTTP API: Fastify, JavaScript ESM. The contract is [`docs/04-API_CONTRACTS.md`](../../docs/04-API_CONTRACTS.md); the structure follows [architecture §4.1](../../docs/03-BACKEND_ARCHITECTURE.md).

## Scripts

```bash
pnpm --filter @devpilot/api dev     # node --watch, reads the root .env
pnpm --filter @devpilot/api start
pnpm --filter @devpilot/api test    # Vitest: app.inject tests plus a real process start/stop
```

## Configuration

`src/config/env.js` reads only the variables below. Invalid values stop the process at startup with exit code 1; the message names the variable, never its value. Empty values count as unset.

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `API_HOST` | `0.0.0.0` | |
| `API_PORT` | `4000` | `0` picks a free port |
| `LOG_LEVEL` | `info` | pino levels, or `silent` |
| `WEB_ORIGIN` | empty | CORS allowlist: comma-separated origins (`https://host[:port]`, no path). Empty allows no cross-origin access. |
| `DEV_AUTH_ACTOR_ID` | none | UUID of the fixed actor of the development auth adapter. Required in `development` and `test`. |

## Behaviour

- **Layout.** `src/app.js` builds the app without listening (`buildApp({ config })`); `src/server.js` validates config, listens, and shuts down gracefully on `SIGINT`/`SIGTERM` (10 s limit).
- **Routes.** The business API is registered under `/api/v1` (`src/routes/index.js`). Health endpoints are outside it.
- **Request IDs.** A well-formed caller `X-Request-Id` (`[A-Za-z0-9_.:-]`, 1–128 chars) is reused; anything else is replaced by `req_<uuid>`. The effective ID is in the `X-Request-Id` response header, in every error body and in every log line (`requestId`).
- **Logs.** JSON (pino) with `service: devpilot-api`. `Authorization`, `Cookie` and `Set-Cookie` headers are redacted. Unexpected errors are logged with their stack; expected rejections at `info` with their `errorCode`.
- **Errors.** One handler sends the contract envelope `{ error: { code, message, details?, requestId } }` for every non-2xx response:
  - `ApiError(code, message, { details })` (`src/common/errors/api-error.js`): the status comes from the contract's code table.
  - Zod and Fastify schema validation errors: `400 VALIDATION_ERROR` with `details[]` (`field` is the dotted path).
  - Malformed JSON, unsupported content type, oversized body: `400 VALIDATION_ERROR`, no input echoed.
  - Unknown route: `404 RESOURCE_NOT_FOUND`.
  - Anything else: `500 INTERNAL_ERROR` with a generic message.
- **Authentication** (contract §11, ROADMAP §3). Everything under `/api/v1` is authenticated, including unknown paths. The adapter turns a request into an actor (`request.actor`, read with `getActor(request)`); no actor → `401 UNAUTHORIZED` before any handler runs. Handlers pass the actor to services, which scope records by `actor.id` (`owner_id`).
  - Until DG-5 the only adapter is the **development adapter** (`src/auth/dev-auth-adapter.js`): every request is the actor from `DEV_AUTH_ACTOR_ID`, whatever its headers.
  - It runs only when `NODE_ENV` is `development` or `test`. With `NODE_ENV=production` the API **refuses to start** (exit code 1). The real adapter (S8) replaces it in `src/auth/auth-adapter.js` without changing routes or services.
- **IDs** (ADR-001). Before a query, path and reference IDs go through `src/common/ids.js`: `requireResourceId(id)` gives `404 RESOURCE_NOT_FOUND`; `requireReferenceId(id, notFound)` throws the field's own unknown-reference error (`PROJECT_NOT_FOUND`, `INVALID_REFERENCE`, …). A malformed ID never yields 400 and never reaches PostgreSQL.
- **Health.** `GET /health/live` and `GET /health/ready` answer `{ "status": "ok" }`. Readiness runs the checks passed to `buildApp({ readinessChecks })` and answers `503 { "status": "unavailable" }` without details when one fails. They are operational endpoints, not part of the business API, so they use no envelope and need no auth.
- **CORS.** `@fastify/cors` with the `WEB_ORIGIN` allowlist; `X-Request-Id` is an allowed and exposed header.

Zod route validation with OpenAPI (issue #12) builds on this skeleton.
