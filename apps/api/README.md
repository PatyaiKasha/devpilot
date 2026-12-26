# @devpilot/api

The DevPilot HTTP API: Fastify, JavaScript ESM. The contract is [`docs/04-API_CONTRACTS.md`](../../docs/04-API_CONTRACTS.md); the structure follows [architecture §4.1](../../docs/03-BACKEND_ARCHITECTURE.md).

## Scripts

```bash
pnpm --filter @devpilot/api dev     # node --watch, reads the root .env
pnpm --filter @devpilot/api start
pnpm --filter @devpilot/api test    # Vitest: app.inject tests plus a real process start/stop
pnpm --filter @devpilot/api openapi [file]  # write the OpenAPI document (default docs/openapi.json)
```

## Configuration

`src/config/env.js` reads only the variables below. Invalid values stop the process at startup with exit code 1; the message names the variable, never its value. Empty values count as unset.

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `API_HOST` | `127.0.0.1` | Address to listen on. Another one (`0.0.0.0`) makes the API reachable from other machines; the `local` adapter refuses it. |
| `API_PORT` | `4000` | `0` picks a free port |
| `LOG_LEVEL` | `info` | pino levels, or `silent` |
| `WEB_ORIGIN` | empty | CORS allowlist: comma-separated origins (`https://host[:port]`, no path). Empty allows no cross-origin access. Production accepts only https origins, and http ones on loopback (`localhost`, `127.x.x.x`, `[::1]`). |
| `TRUST_PROXY` | empty | Reverse proxies in front of the API whose `X-Forwarded-For` is believed: comma-separated IPs, CIDR ranges (not `/0`), `loopback`, `linklocal` or `uniquelocal`. Empty ignores the header. Behind a proxy this must be set, or all clients share one rate limit; list only the proxies, or a client can fake its address. |
| `RATE_LIMIT_MAX` | `300` | Requests per client IP and minute to `/api/v1`, except search. |
| `RATE_LIMIT_SEARCH_MAX` | `120` | Requests per client IP and minute to `GET /api/v1/search`, counted separately. |
| `PROJECT_ROOTS` | empty | Folders that a project's `localPath` may be in: comma-separated absolute paths, never `/`. Empty allows none, so no project can have a local folder. |
| `DEVPILOT_GITHUB_TOKEN` | empty | GitHub token for the project pages (ADR-006), fine-grained and read-only. Empty: public repositories only, 60 requests per hour. |
| `DEVPILOT_JIRA_SITE`, `DEVPILOT_JIRA_CLOUD_ID`, `DEVPILOT_JIRA_EMAIL`, `DEVPILOT_JIRA_TOKEN` | empty | Import of a task from Jira Cloud (ADR-007): site address, cloud ID, account email, API token with the scope `read:jira-work`. While one is empty, the import answers `422 JIRA_NOT_CONFIGURED`; the rest works. |
| `DATABASE_URL` | none | **Required.** `postgresql://` URL of the database. The client connects on the first query. |
| `AUTH_ADAPTER` | `supabase` in production, else `dev` | `dev`, `supabase` or `local`. Production accepts `supabase`, or `local` when chosen explicitly. |
| `AUTH_ISSUER_URL` | none | Supabase Auth issuer, `https://<project-ref>.supabase.co/auth/v1` (no trailing slash). Required by the `supabase` adapter; https in production. The JWKS is read from `<issuer>/.well-known/jwks.json`. |
| `AUTH_AUDIENCE` | none | Expected `aud` claim, `authenticated` for Supabase. Required by the `supabase` adapter. |
| `DEV_AUTH_ACTOR_ID` | none | UUID of the fixed actor of the development auth adapter. Required when that adapter runs. |

## Behaviour

- **Layout.** `src/app.js` builds the app without listening (`buildApp({ config })`); `src/server.js` validates config, listens, and shuts down gracefully on `SIGINT`/`SIGTERM` (10 s limit).
- **Routes.** The business API is registered under `/api/v1` (`src/routes/index.js`): each slice adds its route module to `API_MODULES`. Health endpoints are outside it.
- **Schemas** (contract §13). Route schemas are the shared Zod schemas from `@devpilot/contracts`; no DTO is written twice (`src/plugins/zod-plugin.js`).
  - `body`, `params`, `querystring` and `headers` are parsed with `safeParse`; the handler gets the parsed value (defaults applied, query strings converted to numbers and booleans). Failure: `400 VALIDATION_ERROR`. Strict objects reject unknown fields and parameters; a repeated query parameter arrives as an array and is rejected.
  - Every response is parsed against the schema declared for its status code before it is sent. A response that does not match (a missing field, a field the schema does not know, such as a leaked `owner_id`) is never sent: it is logged and becomes `500 INTERNAL_ERROR`.
  - The app refuses to start when a route uses a hand-written JSON Schema, or when a route under `/api/v1` has no `schema.response`.
- **OpenAPI.** `@fastify/swagger` builds an OpenAPI 3.1 document from the same Zod schemas (`z.toJSONSchema`; request parts as input, responses as output) in `src/plugins/openapi-plugin.js`. It covers `/api/v1` only. Route `summary`, `description` and `tags` go into it as written.
  - Served at `GET /openapi.json` when `NODE_ENV` is not `production` (outside `/api/v1`, no auth).
  - Published as [`docs/openapi.json`](../../docs/openapi.json). After a change of a route or schema run `pnpm openapi` and commit the file: `test/openapi.test.js` fails while it is out of date, or when its version, endpoints or success statuses differ from contract §8. CI also uploads it as the `openapi` artifact of every run.
  - Every error status refers to one shared response, `#/components/responses/Error`.
- **Request IDs.** A well-formed caller `X-Request-Id` (`[A-Za-z0-9_.:-]`, 1–128 chars) is reused; anything else is replaced by `req_<uuid>`. The effective ID is in the `X-Request-Id` response header, in every error body and in every log line (`requestId`).
- **Logs.** JSON (pino) with `service: devpilot-api`. `Authorization`, `Cookie` and `Set-Cookie` headers are redacted. Unexpected errors are logged with their stack; expected rejections at `info` with their `errorCode`.
- **Errors.** One handler sends the contract envelope `{ error: { code, message, details?, requestId } }` for every non-2xx response:
  - `ApiError(code, message, { details })` (`src/common/errors/api-error.js`): the status comes from the contract's code table.
  - Zod validation errors (route schemas or a `.parse` in a handler): `400 VALIDATION_ERROR` with `details[]` (`field` is the dotted path, `code` the Zod issue code).
  - Malformed JSON, unsupported content type, oversized body: `400 VALIDATION_ERROR`, no input echoed.
  - Unknown route: `404 RESOURCE_NOT_FOUND`.
  - Anything else: `500 INTERNAL_ERROR` with a generic message.
- **Authentication** (contract §11, ROADMAP §3). Everything under `/api/v1` is authenticated, including unknown paths. The adapter turns a request into an actor (`request.actor`, read with `getActor(request)`); no actor → `401 UNAUTHORIZED` before any handler runs. Handlers pass the actor to services, which scope records by `actor.id` (`owner_id`).
  - The adapter is chosen in `src/auth/auth-adapter.js` (ADR-002, ADR-003). A configuration that allows none stops the process at startup (exit code 1).
  - **Supabase adapter** (`src/auth/supabase-auth-adapter.js`, the production default): reads `Authorization: Bearer <token>` and verifies the JWT locally with `jose` against the issuer JWKS (fetched once, cached, refetched for an unknown key ID). It checks the signature (`ES256` or `RS256`; never `HS256`), `iss`, `aud`, `exp`, `nbf`, and requires a UUID `sub`, which becomes the actor and `owner_id` (D-013). A rejected token is `401` with the same message for every reason (logged at debug level, never the token). Only token errors are `401`: when the JWKS cannot be fetched, answers an HTTP error or is not a valid key set, the request fails with `500 INTERNAL_ERROR`, so an outage never ends the user's session. A JWKS request times out after 3 s.
  - **Local adapter** (`src/auth/local-auth-adapter.js`, a [local installation](../../docs/05-LOCAL_INSTALLATION.md) without sign-in): every request is the constant `LOCAL_ACTOR_ID`. The API refuses to start with it unless `API_HOST` is a loopback IP address and `TRUST_PROXY` is empty. It also registers `src/plugins/local-access-plugin.js`: every request (health checks and preflights included) whose `Host` is not a loopback name, or whose `Origin` is not in `WEB_ORIGIN`, gets `403 FORBIDDEN`.
  - **Development adapter** (`src/auth/dev-auth-adapter.js`, `development` and `test` only): every request is the actor from `DEV_AUTH_ACTOR_ID`, whatever its headers.
- **IDs** (ADR-001). Before a query, path and reference IDs go through `src/common/ids.js`: `requireResourceId(id)` gives `404 RESOURCE_NOT_FOUND`; `requireReferenceId(id, notFound)` throws the field's own unknown-reference error (`PROJECT_NOT_FOUND`, `INVALID_REFERENCE`, …). A malformed ID never yields 400 and never reaches PostgreSQL.
- **Database** (`src/plugins/database-plugin.js`). `buildApp({ db })` takes a client from `@devpilot/database` (default: one for `DATABASE_URL`), exposes it as `app.db` to route modules, and disconnects it on close. Only repositories use it; Prisma records are mapped to DTOs before they leave the service (architecture §8.5).
- **Modules** (`src/modules/<name>/`): `<name>.routes.js` (schemas from `@devpilot/contracts`, thin handlers), `<name>.service.js` (use cases and rules, receives the actor), `<name>.repository.js` (Prisma, every query scoped by `ownerId`), `<name>.mapper.js`, `<name>.errors.js`.
  - **Projects** (contract §8.1): list (`status` default `active`, `q` on name or description, sort, pagination), create, get, PATCH, archive, restore. PATCH on an archived project and a repeated archive answer `409 ALREADY_ARCHIVED`, a repeated restore `409 NOT_ARCHIVED` (G-07, §12); lifecycle writes are conditional on the current status, so a retry never rewrites timestamps.
  - **GitHub** (contract §7.10, ADR-006): `github.client.js` is the only code that calls GitHub: `https://api.github.com` only, GET only, 8 s per request, redirects within that host only. `buildApp({ gitHubClient })` replaces it in tests, so no test calls GitHub. The service keeps an answer for a minute per repository, because one costs four requests. Errors never carry the token.
  - **Tasks** (contract §8.2): list (archived tasks never listed, `projectId` incl. `null` for global tasks, `status`, `priority`, `q` on title or description, inclusive `dueBefore`/`dueAfter`, sort, pagination), create, get (archived ones too), PATCH, status change, archive, delete. A referenced project must be the actor's (`404 PROJECT_NOT_FOUND`, also as a list filter) and, for a new reference, active (`422 PROJECT_ARCHIVED`); it is locked for the transaction, so a concurrent archive cannot slip in. `position` is server-managed: a new task, or one moved to another scope, gets the scope's maximum + 1000 (G-12) under a per-scope advisory lock. Every status can follow every other. PATCH, status change and a repeated archive on an archived task answer `409 ALREADY_ARCHIVED` (G-07). `sortBy=priority` orders by rank (`low` → `urgent`), not alphabetically; `sortBy=dueDate` puts tasks without a due date last. Deleting is permanent and keeps the finished executions of the task (their `taskId` becomes `null`); an unfinished one answers `409 TASK_IN_USE` (D-025).
  - **Jira** (contract §7.11, ADR-007): `GET /tasks/jira-import`. `jira.client.js` is the only code that calls Jira: `https://api.atlassian.com` only, GET only, 8 s, 2 MB, no redirects. The service takes the issue key out of what the user typed, so a link never decides which address is called. `adf-to-markdown.js` converts the description and names what it left out; `jira.mapper.js` fits the values to the limits of a task. Tests pass a client with a fake `fetch` (`buildApp({ jiraClient })`).
  - **Agent executions** (contract §8.10, ADR-005): create, list, get, poll events, diff, cancel, commit, state of the worker. That state is read from `pg_locks` (D-020): never try to take the worker's lock here, because a worker that starts at that moment would give up. A commit is only a stored request: the worker makes it. The API never starts an agent: it writes a `queued` row, and the worker (`apps/worker`) takes it. `src/shared.js` (`@devpilot/api/shared`) is what the worker reuses from here. Creating one share-locks the profile, task and project, checks them, and stores a copy of the agent's input (`input_snapshot`: profile, project with its folder, linked documents that are not archived, task), which no endpoint returns. Cancelling locks the row, so it cannot collide with the worker: a queued row becomes `cancelled` with an event, a started one only gets `cancel_requested_at`. A poll reads the status and the events from one snapshot, so a final status never hides later events.
- **Health.** `GET /health/live` and `GET /health/ready` answer `{ "status": "ok" }`. Readiness runs the checks passed to `buildApp({ readinessChecks })` (default: one `SELECT 1` against the database) and answers `503 { "status": "unavailable" }` without details when one fails. They are operational endpoints, not part of the business API, so they use no envelope and need no auth.
- **Rate limiting** (`src/plugins/rate-limit-plugin.js`). `@fastify/rate-limit` counts requests under `/api/v1` per client IP (IPv6: per /64) before authentication, unknown paths included. Above the limit: `429 RATE_LIMITED` with `Retry-After` in seconds. Health endpoints and CORS preflights are not limited. Counters are kept in the process: they restart with it, and several instances would each have their own. Sign-in attempts go to Supabase Auth, which has its own limits.
- **CORS.** `@fastify/cors` with the `WEB_ORIGIN` allowlist; `X-Request-Id` is an allowed and exposed header.
