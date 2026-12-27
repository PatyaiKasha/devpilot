# @devpilot/worker

Runs queued agent executions with Claude Code, one at a time (contract §7.8 and §8.10, ADR-004, ADR-005). The API writes `queued` rows; this separate process takes them, so restarting the API does not stop a run.

> **Read the changes before you run anything in the project.** The security review that ADR-005 requires, with the remaining risks, is in [`docs/research/worker-security-review.md`](../../docs/research/worker-security-review.md) (issue #178). `pnpm local:start` starts the worker, `pnpm dev` does not. The web application starts executions and shows them as "Runs".

## Run

Needs Linux (it finds processes through `/proc`) with `setpriv` from util-linux, Git 2.41 or newer, and Claude Code 2.1.355 or newer, signed in with a Claude subscription.

```bash
pnpm local:start                       # the installed DevPilot, with .env.production
pnpm --filter @devpilot/worker start   # development: reads the root .env; stop with Ctrl+C
```

| Variable | Default | Meaning |
|---|---|---|
| `AUTH_ADAPTER` | none | **Must be `local`**, for the API too: the worker runs only executions of the local owner. |
| `DATABASE_URL` | none | **Required.** The database of the API. |
| `PROJECT_ROOTS` | empty | As in the API: folders that projects may be in. These folders are taken out of `PATH`, so keep `claude` and `git` outside them. |
| `CLAUDE_CODE_PATH` | `claude` | The CLI: a name found in `PATH`, or an absolute path outside `PROJECT_ROOTS`. |

## Behaviour

- **One worker.** A PostgreSQL session lock admits one worker per database. The API looks for the same lock to tell whether the worker is running (D-020). If its connection is lost, the worker stops the run and exits with 1.
- **Queue.** Oldest first. An execution created more than 24 hours ago becomes `failed` with `queue_expired`. Every status change locks the row, as a cancel in the API does, and writes its event in the same transaction.
- **Before a run:** the folder is still an allowed Git working tree with a commit without submodules and without uncommitted changes; the CLI is new enough and signed in with a subscription. `claude auth status` prints account details: they are neither stored nor logged.
- **The CLI** gets the flags of `src/agent/claude-arguments.js`, the prompt on stdin and an environment by allowlist. Do not change the flags without repeating the probe in `docs/research/claude-code-file-rules.md`. If its first message shows other tools, an MCP server or an API key, it is killed at once.
- **Orchestrated runs** (ADR-008): when agents were added to an execution, the CLI also gets `--agent orchestrator` and a file with the agents (`src/execution/agents-file.js`), in a private folder under the temporary folder that is removed when the CLI is gone, or by the next worker after a crash. The CLI knows them as `agent_1`, `agent_2`…, so the name of a profile cannot equal a built-in agent. The main agent can read, search and start these agents. It is told to begin the text for each agent with why it starts it, and to say at the end which ones it did not use and what nobody checked; this is a request, not a guarantee; the worker numbers the starts and stops the run at the 11th. The first message of the CLI does not show the tools of added agents, so the worker follows every step and also stops the run when a forbidden tool succeeds, or when an agent starts that was not added, or in the background, or in another folder. A refused attempt is stored as `action_denied` and the run goes on. Do not change the flags without repeating the probe in `docs/research/claude-code-orchestrator.md`.
- **Stopping** (cancel, time limit, shutdown): SIGTERM, up to 5 s, then SIGKILL to every process of the run. They are found by the variable `DEVPILOT_EXECUTION_ID` in their environment and by their parents, because killing the CLI alone leaves its children running.
- **After a run,** also a failed or cancelled one, the changed files and the diff against the base commit are stored. Git works on a temporary index, so nothing is written to the repository, and attributes come from the base commit, so an edited `.gitattributes` cannot hide a change. Files that the events name as written are included even when Git ignores them. Git filters are off, except those of Git LFS, because they could start a script of the project. Hooks named in the configuration are off too. Nothing is pushed or reverted, and nothing is committed without a request.
- **Commit on request** (`src/execution/committer.js`, D-018): between runs, before the next one, the worker answers the requests that the API stored. It builds the tree of the changes again; if it is not the stored one, `HEAD` moved or something else is staged, nothing changes and the request fails. The commit is made with `commit-tree` and `update-ref`, so no hook, editor or signing program starts. The hash is stored before the branch moves: after a crash the next worker finds the commit and does not make a second one. If the index cannot be refreshed after the commit (a warning in the log), `git reset` in the project does it.
- **Suggested commit message** (`src/execution/suggester.js`, D-022): after a run whose changes can be committed is stored, a second call of the CLI writes a message from them. It sends the diff of the files a commit would contain, without the content of closed files and shortened to about 60,000 characters, the list of files, the request, the title of the task and the last ten commit subjects to the vendor, and it uses the plan limit. The model is a small one, set in `SUGGESTION_MODE`. The call has no tools and starts in an empty temporary folder: **never start it in the project**, because the CLI would include files that the diff mentions as `@file`. It ends after a minute, when the owner asks for the commit, or when the worker stops. Then, and after any error, there is no suggestion and no second try. The next run waits for the call.
- **After a crash,** the kernel ends the CLI at once; the next start kills any other process left behind and finishes the execution as `worker_stopped`, or `cancelled` if that was requested.
- **Logs** are JSON lines with IDs, statuses and codes; never prompts, file contents or CLI output.

## Known gaps

- A commit uses the `.gitattributes` of the base commit, as the diff does. If the run changed how files are normalized there, `git status` can show those files as modified after the commit.
- A project with Git submodules is refused.
- An ignored file is compared with the base commit, so it appears as added, with its whole content. If a write to it was interrupted, it may be missing.
- At most 1,000 changed files are listed. The diff has the rest, or says that it was cut.
- A suggestion is not made for a run that a crash interrupted, or after a failure of the CLI itself (sign-in, plan limit).
- Reaching a plan limit has been tested with a fake CLI only.

## Tests

`pnpm --filter @devpilot/worker test` uses a fake CLI (`test/fake-claude.js`), temporary Git projects (`test/workspace.js`) and the `_test` database. `e2e/runs.spec.js` uses the same fake CLI and projects. No subscription is needed.
