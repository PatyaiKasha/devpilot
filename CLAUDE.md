# DevPilot: instructions for Claude Code

DevPilot is a personal AI development workspace. This repository is a pnpm monorepo (Node 26 LTS, ESM, JavaScript only) and it is **public**: never write personal data, local paths or secrets into tracked files, commits, issues or PRs.

@AGENT_HANDOFF.md

## Where things are

- `README.md`: setup, root scripts, layout, conventions, documentation map.
- `ROADMAP.md`: **the single plan**: slices S0–S8, decision gates, Definition of Done (§5).
- `docs/04-API_CONTRACTS.md`: **the authoritative API contract**; accepted clarifications G-01…G-15 are in §19. `packages/contracts` implements it; everything else conforms to it.
- `DECISIONS_AND_OPEN_QUESTIONS.md` (D-xxx) and `docs/adr/`: accepted decisions. Do not change one silently: raise it.
- `packages/<name>/README.md`: package-specific details (for example, the database workflow).

## Commands

```bash
pnpm install                    # also runs prisma generate
pnpm lint                       # ESLint + Stylelint, must pass in CI ("Lint")
pnpm test                       # every workspace + test:repo; must pass in CI ("Unit, contract and API tests")
pnpm test:repo                  # repository-level tests in test/ (the hooks)
pnpm --filter @devpilot/<pkg> test
pnpm db:up / db:down            # local PostgreSQL 17 (compose.yaml)
pnpm db:migrate / db:seed / db:reset:test
```

Database tests need PostgreSQL with a `devpilot_test` database (`DATABASE_URL` in `.env`, see `.env.example`). The test reset refuses any database whose name does not end in `_test`.

## Code rules

- JavaScript ESM only: no TypeScript, TSX or CommonJS. kebab-case file names (ESLint enforces it). No Prettier.
- Zod schemas use `z.strictObject`; query parsing is strict. No Prisma types leak into `packages/contracts`.
- Web: Next.js **Pages Router** only, React function components, CSS Modules only.
- MVP boundary: deferred capabilities (workflows, provider inference, sessions, live integrations) never appear as working features. Three exceptions after the MVP: agent executions, limited to ADR-005 and ADR-008 (files only, local installation; one agent of a run may start others that the owner added, so far through the API only), GitHub data on the project page, limited to ADR-006 (read-only, on request), and the import of a task from Jira, limited to ADR-007 (one issue, read-only, on request).
- A contract change follows contract §15: document, schemas, backend, frontend, OpenAPI and tests in one change.
- Pin exact versions when `latest` on npm is a pre-release (see `packages/database` and Prisma).

## Workflow

- One GitHub issue → one branch (`feat/<N>-…`, `chore/<N>-…`, `ci/<N>-…`) → one PR. Commit and PR carry `Closes #N`. Conventional commit subjects (`feat(scope): …`).
- Start an issue with `/start-issue <N>` (Project status and slice, epic link, branch from an up-to-date `main`); hand it over with `/handoff-pr` (mutation check, PR from the template, CI report). Skills live in `.claude/skills/`, their scripts in `scripts/github/`.
- **Never merge a PR** and never enable or disable auto-merge. Never push to `main` or force-push (the `main` ruleset requires CI).
- The **Auto-merge** workflow (`scripts/github/auto-merge-policy.js`) enables auto-merge when the PR is low-risk and the "Not verified" section says "nothing". It runs from `main` on `workflow_run` after the **Auto-merge trigger** workflow (`pull_request`); GitHub blocks `pull_request_target` on public repositories. GitHub merges once the required checks pass, including **AI review** and CodeQL.
- The **Close linked issues** workflow (`scripts/github/close-linked-issues.js`) closes the `Closes #N` issues of merged PRs, because GitHub does not do it for merges made with `GITHUB_TOKEN`. It runs after the PR checks complete and once a day; an issue reopened after the merge stays open.
- The **AI review** (required check) is the reviewer: `pass` lets GitHub merge, `block` sends the PR back for rework. Paths are in two tiers in `auto-merge-policy.js`: **AI-gated** (`AI_GATED_PATHS`: Prisma migrations, root manifests, the API contract, the roadmap) still auto-merge, with extra review checks; **owner-only** (`RISKY_PATHS`: `.github/`, `.claude/`, `scripts/github/`, `CLAUDE.md`, `AGENT_HANDOFF.md`, `LICENSE`, the decision log and ADRs) get `needs-owner`.
- PRs touching owner-only paths, with something not verified, or on `hold` get `needs-owner` and the owner merges them.
- On `block`: fix, push and wait for the next review. After three blocked rounds in a row, or when a blocking item looks wrong, add `hold`, explain in a PR comment and ask the owner.
- To stop auto-merge, add the label `hold`. Never remove `needs-owner` or `hold`, and never word "Not verified" to dodge review.
- Commits use the GitHub noreply email that is configured as the local `user.email`; a hook blocks commits otherwise.
- Fill in `.github/pull_request_template.md` (Definition of Done, Verification, Not verified).
- Before handing over a PR: CI is green, the CI log shows the tests actually ran, and the PR body records the CI result and anything not verified. If new tests pass on the first run, check that they can fail (break the code, see the test fail, restore).
- Recommend one option rather than listing many; ask the owner when a choice changes an accepted decision.

## Harness

`.claude/settings.json` holds shared permissions and hooks (`.claude/hooks/`):

- `guard-bash.js` (PreToolUse, Bash): blocks `gh pr merge`, force-push, pushing to `main`, and commits whose author email is not a GitHub noreply address.
- `guard-bash.js` checks only executable text: quoted strings and heredoc bodies are ignored unless the command runs a shell or interpreter. Put long texts (PR bodies, comments) in files and pass them with `--body-file`.
- `protect-files.js` (PreToolUse, Edit/Write): blocks hand edits to Prisma migrations already on `main`, `pnpm-lock.yaml` and the generated Prisma Client. Change the schema and add a new migration instead.
- `lint-edited.js` (PostToolUse, Edit/Write): runs `eslint --fix` on the edited JS file and reports remaining errors.
- `session-context.js` (SessionStart): prints the branch, linked issue, PR and checks status, and uncommitted changes.

The hooks are covered by `test/hooks/` and the scripts by `test/github-scripts.test.js` (`auto-merge-policy.js` and `ai-review-report.js` by `test/auto-merge-policy.test.js` and `test/ai-review-report.test.js`); change them together. Personal overrides go in `.claude/settings.local.json` (gitignored).
