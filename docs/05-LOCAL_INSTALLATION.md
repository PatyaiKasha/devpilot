# DevPilot: local installation

DevPilot runs on its owner's computer only, without sign-in ([ADR-003](adr/ADR-003-hosting.md)). This document covers installing, starting, updating and checking it. For development, see the [`README`](../README.md).

> **Before you enter real data:** automatic backups and the tested restore procedure come with issue #57. Until then the only dumps are the ones made by an update.

## Install

You need Node.js 26, pnpm 12, and Docker or Podman with Compose. In the repository, on `main`:

```bash
pnpm install
pnpm local:install
```

`pnpm local:install` does this, and can be repeated safely:

1. creates `.env.production` from `.env.production.example` if there is none, and writes the container engine it found into it;
2. installs the dependencies and builds the web app (into `apps/web/.next-local`);
3. starts PostgreSQL and creates the database `devpilot_production` if it is missing; an existing one is dumped first;
4. applies the migrations (`prisma migrate deploy`). The API never does this itself.

The web app is built before the database is touched, so a failed build leaves the data as it was. If the dump fails, no migration runs.

## Start and stop

```bash
pnpm local:start
```

It starts PostgreSQL, the API and the web app, waits until all of them answer, and prints the address: <http://localhost:3000>. They run until Ctrl+C or until the terminal is closed. There is no autostart. If one process fails, the other is stopped too and the message names the log to read.

PostgreSQL keeps running after Ctrl+C; stop it with `docker compose stop` or `podman compose stop`.

DevPilot and `pnpm dev` use the same ports (3000 and 4000), so only one can run at a time.

## Update

Stop DevPilot, then:

```bash
git switch main && git pull
pnpm local:install
pnpm local:start
```

The installation runs the code of this checkout. Run `local:install` and `local:start` on `main` only: a feature branch may bring a migration that is not final, and it would change your real data. `local:start` refuses to run when the database does not match the migrations of the checkout.

## Health and logs

```bash
pnpm local:status    # exit code 1 if something does not answer
```

| What | Where |
|---|---|
| API and database | `http://127.0.0.1:4000/health/ready` (`/health/live`: the API process only) |
| Logs | `~/.local/share/devpilot/logs/`: `api.log` (JSON lines), `web.log`, and `*.previous.log` of the run before |
| Dumps made by updates | `~/.local/share/devpilot/backups/devpilot_production-<UTC time>.dump`, readable only by you. They are not deleted automatically. |

Every error in the app shows a request ID: search for it in `api.log`.

## Settings

`.env.production` (gitignored) holds the settings; the comments in `.env.production.example` explain them. `pnpm local:*` reads only this file: DevPilot variables from the shell or from the development `.env` are ignored. After changing `NEXT_PUBLIC_API_BASE_URL`, run `pnpm local:install` again.

## Security

- PostgreSQL, the API and the web app listen on `127.0.0.1` only. The API refuses to start without sign-in on any other address or behind a proxy.
- The API answers `403 FORBIDDEN` to a request whose `Host` is not a loopback name or whose `Origin` is not in `WEB_ORIGIN`, so other websites open in the browser cannot use it.
- Whoever can use your system account can read the data.

## Your data

- It is in the container volume `devpilot_postgres-data`, next to the development databases. **`docker compose down -v` deletes all of it, real data included.** Never use `-v`.
- Docker and Podman have separate volumes. `CONTAINER_ENGINE` in `.env.production` fixes the one that holds your data.
