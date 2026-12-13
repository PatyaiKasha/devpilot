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
- MVP boundary: deferred capabilities (agent execution, workflows, provider inference, sessions, live integrations) never appear as working features.
- A contract change follows contract §15: document, schemas, backend, frontend, OpenAPI and tests in one change.
- Pin exact versions when `latest` on npm is a pre-release (see `packages/database` and Prisma).

## Workflow

- One GitHub issue → one branch (`feat/<N>-…`, `chore/<N>-…`, `ci/<N>-…`) → one PR. Commit and PR carry `Closes #N`. Conventional commit subjects (`feat(scope): …`).
- Work is tracked in the GitHub Project "DevPilot MVP": set the issue to In Progress when starting.
- **Never merge a PR**; the owner merges. Never push to `main` or force-push (the `main` ruleset requires CI).
- Commits use the GitHub noreply email that is configured as the local `user.email`; a hook blocks commits otherwise.
- Fill in `.github/pull_request_template.md` (Definition of Done, Verification, Not verified).
- Before handing over a PR: CI is green, the CI log shows the tests actually ran, and the PR body records the CI result and anything not verified. If new tests pass on the first run, check that they can fail (break the code, see the test fail, restore).
- Recommend one option rather than listing many; ask the owner when a choice changes an accepted decision.

## Harness

`.claude/settings.json` holds shared permissions and hooks (`.claude/hooks/`):

- `guard-bash.js` (PreToolUse, Bash): blocks `gh pr merge`, force-push, pushing to `main`, and commits whose author email is not a GitHub noreply address.
- `lint-edited.js` (PostToolUse, Edit/Write): runs `eslint --fix` on the edited JS file and reports remaining errors.

The hooks are covered by `test/hooks/`; change them together. Personal overrides go in `.claude/settings.local.json` (gitignored).
