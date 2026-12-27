# ADR-005 — First version of agent executions: files only, PostgreSQL queue, polling

**Status:** Accepted  
**Date:** 23 December 2026  
**Decided by:** project owner (issue #162, E-00…E-08)  
**Recorded as:** D-016  
**Amended:** 23 December 2026, files with keys and passwords (issue #170); 23 December 2026, commit on request (issue #187, D-018); 24 December 2026, suggested commit message (issue #210, D-022); 27 December 2026, orchestrated runs, not built yet (ADR-008, D-026)  
**Builds on:** ADR-003 (local, one user), ADR-004 (the vendor's CLI on the owner's subscription)  
**Affects:** `04-API_CONTRACTS.md` §21; `03-BACKEND_ARCHITECTURE.md` §3, §11, §12, §14 and Phase 7

## Context

ADR-004 chose Claude Code as the first agent adapter. A probe (`docs/research/claude-code-cli-probe.md`) showed that a Node process can start it on the subscription, follow it and stop it. It also showed two limits: a command the agent is allowed to run can write outside the project, and a hard kill leaves that command running.

The architecture planned Redis, BullMQ and SSE for this phase. It was written before DevPilot became a single-user application on one computer.

## Decision

1. **Files only.** The agent can read, search, edit and write files of one project. It cannot run commands. Running them needs an operating-system sandbox and a new decision.
2. **A project has a local folder.** A new nullable Project field, `localPath`, must be a Git working tree inside a folder that the server configuration allows.
3. **A run starts from a clean Git working tree.** DevPilot shows the changed files and the diff. It never commits, pushes or reverts: the owner does. (Commit: see the addition below.)
4. **The queue is a PostgreSQL table**, and one execution runs at a time. No Redis and no BullMQ.
5. **A separate worker process** (`apps/worker`) starts the CLI, so restarting the API does not stop a run.
6. **The browser polls** for new events every second or two. Every event is stored with a sequence number, so SSE can be added later without changing the data.
7. **No approval questions in this version.** Edits inside the project are applied, and everything else is denied and shown. `.env*`, `.git`, the agent's own settings, and files with keys and passwords are closed to the agent (see the addition below).
8. **The run keeps a snapshot** of what the agent received: profile, project instructions, linked knowledge documents, task and request.
9. **A time limit per run**, 15 minutes by default. No automatic retry.

## Addition: files with keys and passwords

Accepted by the owner on 23 December 2026. The agent cannot read, find or write these files, at any depth of the project:

- keys and certificates: `*.pem`, `*.key`, `*.p12`, `*.pfx`;
- SSH keys: `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*`;
- sign-in settings of tools: `.npmrc`, `.netrc`, `.pypirc`;
- `credentials*.json` and everything in a folder named `secrets`.

The list works by name, so it cannot be complete: a password in an ordinary file stays readable, and what the agent reads goes to the vendor. A project that needs a change in one of these files gets it from the owner.

## Addition: commit on request

Accepted by the owner on 23 December 2026 (issue #187). It changes decision 3:

1. DevPilot commits the changes of a run only when the owner asks for it on the page of that run. It never pushes or reverts.
2. Every finished run with changes can be committed, also a failed or cancelled one. The dialog names the status.
3. The commit contains all changes of the run or nothing: no choice of files. Files that Git ignores are shown but not committed, and the dialog says so.
4. The author is the owner, from the Git settings of the project, without a trailer that names the agent. Without a name or email the commit is refused with an explanation.
5. When the diff was cut or the list of files is full, there is no button, because the owner has not seen everything. The page points to `git diff`.

The worker makes the commit, between runs. What is committed is what was shown: if a file, the index or `HEAD` changed after the run, nothing is committed. No hook, editor, signing program or filter of the project starts, so checks that the owner keeps in a `pre-commit` hook do not run either.

## Addition: suggested commit message

Accepted by the owner on 24 December 2026 (issue #210). The message of the commit dialog starts with a description of what the run changed. The owner still reads, edits and confirms it.

1. **Source.** A second, short call of Claude Code after the run. It gets the diff and has no tools.
2. **When.** By itself, once, after a run whose changes can be committed. The use of the plan limit for runs that are never committed is accepted.
3. **What is sent.** The diff without the files that Git ignores, the request, and the title of the task.
4. **Format.** In English: a subject of at most 72 characters and, when useful, a short body, in the style of the last commit subjects of the project. Those subjects are sent too.
5. **Model.** A small, fast one, set in the worker and not in the agent profile.

The run is stored as finished before the call. A failure, a timeout (one minute), a plan limit or a stopped worker leaves no suggestion, changes nothing else, and is not repeated. The call ends as soon as the owner asks for the commit. The content of files that decision 7 closes to the agent is left out as well; only their names are sent. A long diff is shortened, the list of files is not.

The diff is untrusted, and the CLI replaces `@file` in a prompt with the content of that file even without tools. The call therefore starts in an empty temporary folder, with a rule against reading (`docs/research/claude-code-file-rules.md`).

## Conditions before the worker is used on real projects

- The rules that close `.env*`, `.git`, the agent's settings and the files of the addition above are tested against the real CLI, not only configured.
- A symbolic link inside the project cannot lead the agent outside it.
- The conditions of ADR-004 hold: no vendor credentials in DevPilot, an allowlisted environment, the `local` auth adapter only.
- A security review covers the new ability to change files on the computer.

## Options not chosen

- **Commands with an allowlist.** An allowed `pnpm test` runs whatever the project's scripts contain, and the agent can edit those scripts. The allowlist would look like a boundary without being one.
- **Redis and BullMQ.** Retries, scheduling and many workers are not needed for one user and one run at a time, and another service would have to be installed, secured and backed up.
- **Running the CLI inside the API process.** Simpler, but every API restart or update would stop a run.
- **A separate Git worktree for each run.** It would allow runs beside uncommitted work and in parallel, but adds merging. It can come later.

## Consequences

- The owner runs the tests after a run: the agent cannot check its own work by running it.
- The owner must commit or stash before each run. The changes of the previous run can be committed on its page.
- The agent can change files that run later, such as `package.json` scripts. Reviewing the diff before running anything is part of the workflow, and the interface must say so.
- One run at a time means that a long run delays the next one.
- The contract describes executions in its own section, marked as not implemented, until the endpoints exist.
