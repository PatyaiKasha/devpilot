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
- **Health.** `GET /health/live` and `GET /health/ready` answer `{ "status": "ok" }`. Readiness runs the checks passed to `buildApp({ readinessChecks })` and answers `503 { "status": "unavailable" }` without details when one fails. They are operational endpoints, not part of the business API, so they use no envelope and need no auth.
- **CORS.** `@fastify/cors` with the `WEB_ORIGIN` allowlist; `X-Request-Id` is an allowed and exposed header.

Actor context and the dev auth adapter (issue #11) and Zod route validation with OpenAPI (issue #12) build on this skeleton.
