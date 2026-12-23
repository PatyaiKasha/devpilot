# @devpilot/worker

Runs queued agent executions with Claude Code, one at a time (contract §7.8 and §8.10, ADR-004, ADR-005). The API writes `queued` rows; this separate process takes them, so restarting the API does not stop a run.

> **Not for real projects yet.** ADR-005 requires a security review first (issue #178). Until then neither `pnpm dev` nor `pnpm local:start` starts the worker, and the web application does not offer executions.

## Run

Needs Linux (it finds processes through `/proc`), Git 2.41 or newer, and Claude Code 2.1.355 or newer, signed in with a Claude subscription.

```bash
pnpm --filter @devpilot/worker start   # reads the root .env; stop with Ctrl+C
```

| Variable | Default | Meaning |
|---|---|---|
| `AUTH_ADAPTER` | none | **Must be `local`**, for the API too: the worker runs only executions of the local owner. |
| `DATABASE_URL` | none | **Required.** The database of the API. |
| `PROJECT_ROOTS` | empty | As in the API: folders that projects may be in. Programs in these folders are never started, so keep `claude` and `git` outside them. |
| `CLAUDE_CODE_PATH` | `claude` | The CLI: a name found in `PATH`, or an absolute path. |

## Behaviour

- **One worker.** A PostgreSQL session lock admits one worker per database. If its connection is lost, the worker stops the run and exits with 1.
- **Queue.** Oldest first. An execution created more than 24 hours ago becomes `failed` with `queue_expired`. Every status change locks the row, as a cancel in the API does, and writes its event in the same transaction.
- **Before a run:** the folder is still an allowed Git working tree with a commit and without uncommitted changes; the CLI is new enough and signed in with a subscription. `claude auth status` prints account details: they are neither stored nor logged.
- **The CLI** gets the flags of `src/agent/claude-arguments.js`, the prompt on stdin and an environment by allowlist. Do not change the flags without repeating the probe in `docs/research/claude-code-file-rules.md`. If its first message shows other tools, an MCP server or an API key, it is killed at once.
- **Stopping** (cancel, time limit, shutdown): SIGTERM, up to 5 s, then SIGKILL to every process of the run. They are found by the variable `DEVPILOT_EXECUTION_ID` in their environment and by their parents, because killing the CLI alone leaves its children running.
- **After a run,** also a failed or cancelled one, the changed files and the diff against the base commit are stored. Git works on a temporary index, so nothing is written to the repository, and attributes come from the base commit, so an edited `.gitattributes` cannot hide a change. Nothing is ever committed or reverted: after a run, commit or discard the changes yourself.
- **After a crash,** the next start kills the processes left behind and finishes the execution as `worker_stopped`, or `cancelled` if that was requested.
- **Logs** are JSON lines with IDs, statuses and codes; never prompts, file contents or CLI output.

## Known gaps

- Files that Git ignores are not in the diff. This includes files the agent hides by editing `.gitignore` (that edit itself is in the diff). The events name every file the agent wrote.
- Changes inside a submodule appear only as a changed submodule.
- Reaching a plan limit has been tested with a fake CLI only.

## Tests

`pnpm --filter @devpilot/worker test` uses a fake CLI (`test/fake-claude.js`), temporary Git projects and the `_test` database. No subscription is needed.
