# DevPilot: local installation

DevPilot runs on its owner's computer only, without sign-in ([ADR-003](adr/ADR-003-hosting.md)). This document covers installing, starting, updating and checking it. For development, see the [`README`](../README.md); for what DevPilot does not do, the [known limitations](06-KNOWN_LIMITATIONS.md).

> **Before you enter real data,** set up the copy on an external disk ([Backups](#backups)). Without it, a disk failure loses everything.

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

It starts PostgreSQL, the API, the web app and the worker that runs agents, waits until the API and the web app answer, and prints the address: <http://localhost:3000>. They run until Ctrl+C or until the terminal is closed. There is no autostart. If the API or the web app fails, everything is stopped and the message names the log to read.

DevPilot works without the worker: if it stops, or on a computer without Linux, you see a warning in the terminal and on the pages of **Runs**, and agent runs stay in the queue. The worker starts queued runs at any time while DevPilot runs. Ctrl+C stops a running agent and stores its changes so far, which can take up to 30 seconds.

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

Then check the update: `pnpm local:status` reports the API and the web app as running and a backup from today, the Overview opens, and one of your projects shows its tasks and documents. If something is wrong, [restore](#restore) the backup made before the update.

## Health and logs

```bash
pnpm local:status    # exit code 1 if the API or the web app does not answer
```

It reports the worker too, but a stopped worker does not change the exit code: DevPilot works without it. The pages of **Runs** show a warning while the worker is not running. To start it again, stop DevPilot with Ctrl+C and run `pnpm local:start`. `worker.log` says why it stopped; the next start keeps it as `worker.previous.log`.

| What | Where |
|---|---|
| API and database | `http://127.0.0.1:4000/health/ready` (`/health/live`: the API process only) |
| Logs | `~/.local/share/devpilot/logs/`: `api.log` (JSON lines), `web.log`, `worker.log` (JSON lines), and `*.previous.log` of the run before |
| Backups | `~/.local/share/devpilot/backups/`, see [Backups](#backups) |

Every error in the app shows a request ID: search for it in `api.log`.

## Backups

DevPilot dumps its database (`pg_dump`) at every `pnpm local:start`, every 24 hours while it runs, and before every update and restore. A dump is kept only if PostgreSQL can read it. If a backup fails, DevPilot still starts and prints a warning: do not ignore it. `pnpm local:status` shows when the last dump was made.

- **Where:** `~/.local/share/devpilot/backups/devpilot_production-<UTC time>.dump`, readable only by you.
- **What is kept:** every dump of the last 48 hours, the newest of each of the last 7 days that have one, and the newest of each of the last 4 such weeks. The rest is deleted automatically. To keep a dump for longer, copy it to another folder.
- **Not included:** `.env.production` and the logs. The settings can be created again from the template.

### Copy on an external disk

Create a folder on the disk and put its absolute path into `.env.production`, then restart DevPilot:

```dotenv
BACKUP_COPY_DIR=/run/media/you/backup-disk/devpilot
```

DevPilot copies the dumps there at every start and update, and checks every hour while it runs. Dumps made while the disk was disconnected are copied when it is back. The same retention applies there; other files in the folder are not touched. If the folder is missing, or turns out to be on the same disk as the backups (an unmounted disk), DevPilot warns and does not write to it.

The dumps are not encrypted: anyone with the disk can read them. Use an encrypted disk (for example LUKS) if that matters. Before unplugging, unmount the disk.

## Restore

Stop DevPilot, then:

```bash
pnpm local:restore                 # lists the dumps in both places
pnpm local:restore <name or path>
pnpm local:start
```

The dump is restored into a new database and brought to the current version first. Only then is the current data dumped and replaced, in one step. If anything fails before that, your data stays as it was. The command prints the name of the dump with the replaced data, so you can go back the same way.

A dump from a newer version of DevPilot is refused: update first.

**On a new computer:** clone the repository, run `pnpm install && pnpm local:install`, then `pnpm local:restore <path on the external disk>`.

Once in a while, check that it works: restore the latest dump from the external disk and look at your data.

## Settings

`.env.production` (gitignored) holds the settings; the comments in `.env.production.example` explain them. `pnpm local:*` reads only this file: DevPilot variables from the shell or from the development `.env` are ignored. After changing `NEXT_PUBLIC_API_BASE_URL`, run `pnpm local:install` again.

**Folders of your projects.** A project can have a local folder: the Git folder in which agents work when you start a run (**Runs** in the app). Type its path in the project form, or choose it with **Browse…**. Agents are run by the worker ([what it needs](../apps/worker/README.md#run), [what to watch for](research/worker-security-review.md)). DevPilot accepts only folders inside those listed in `PROJECT_ROOTS`; empty means none. Put the narrowest folder that holds your projects there, not your whole home folder, and restart DevPilot:

```
PROJECT_ROOTS=/path/to/projects
```

**GitHub.** A project with an address on `github.com` shows its open pull requests, issues and latest commits. Public repositories need no setting. For private ones, and when GitHub's limit of 60 requests per hour is too low, create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):

1. **Repository access:** only the repositories you need.
2. **Permissions → Repository permissions:** **Contents**, **Issues** and **Pull requests**, each **Read-only** (**Metadata** is added by itself). Nothing else.
3. Put the token into `.env.production` and restart DevPilot:

```dotenv
DEVPILOT_GITHUB_TOKEN=
```

Only the API gets the token, and it sends it to `api.github.com` only. It is not in the backups. When it expires, the panel says that GitHub refused the access: create a new one.

**Jira.** **Import from Jira** on the tasks pages fills in a new task from an issue of Jira Cloud. It needs four settings:

1. **Site:** the address of your Jira, `https://<name>.atlassian.net`.
2. **Cloud ID:** open `https://<name>.atlassian.net/_edge/tenant_info` in the browser and copy `cloudId`.
3. **Token:** on [the page of your API tokens](https://id.atlassian.com/manage-profile/security/api-tokens) choose **Create API token with scopes**, the app **Jira** and the scope `read:jira-work` only. A token without scopes does not work here.
4. **Email:** the one of the Atlassian account that created the token. DevPilot sees the issues that this account sees.

Put them into `.env.production` and restart DevPilot:

```dotenv
DEVPILOT_JIRA_SITE=
DEVPILOT_JIRA_CLOUD_ID=
DEVPILOT_JIRA_EMAIL=
DEVPILOT_JIRA_TOKEN=
```

Only the API gets them, and it sends the token to `api.atlassian.com` only. They are not in the backups. A token lives for at most 365 days; when it has expired, the import says that Jira refused the access: create a new one.

## Security

- PostgreSQL, the API and the web app listen on `127.0.0.1` only. The API refuses to start without sign-in on any other address or behind a proxy.
- The API answers `403 FORBIDDEN` to a request whose `Host` is not a loopback name or whose `Origin` is not in `WEB_ORIGIN`, so other websites open in the browser cannot use it.
- Whoever can use your system account can read the data.

## Your data

- It is in the container volume `devpilot_postgres-data`, next to the development databases. **`docker compose down -v` deletes all of it, real data included.** Never use `-v`.
- Docker and Podman have separate volumes. `CONTAINER_ENGINE` in `.env.production` fixes the one that holds your data.
