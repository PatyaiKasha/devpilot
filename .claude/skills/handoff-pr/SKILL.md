---
name: handoff-pr
description: Hand over the current DevPilot issue branch as a pull request - local checks, mutation check of new tests, commit, push, open the PR from the template, wait for CI and CodeQL, record verified test counts and what was not verified. Use when the work on an issue is done and it is time to open or update its PR.
argument-hint: '[pr-number]'
---

# Hand over a PR

Never merge, never enable or disable auto-merge, and never push to `main`. Never remove `needs-owner` or `hold`, and never word "Not verified" to dodge review.

## 1. Local checks

- `pnpm lint` and the tests affected by the change (`pnpm test` when unsure; the database suites need PostgreSQL, see `packages/database/README.md`).
- Run `git diff main...HEAD` and the uncommitted diff. Look for leftovers: debug output, `.only`, TODOs without an issue, and personal data. This repository is public.

## 2. Mutation check (new or changed tests)

Before committing, break the code under test on purpose. Flip a condition, drop a validation, or return early. Confirm that the new tests fail, then restore the code (`git checkout -- <file>` or undo the edit). Note which change made which tests fail. If they did not fail, the tests are not testing the change: fix them first.

If a script runs the mutations with a time limit, a timeout must stop the whole process group, not only `npx` or `pnpm`. A mutation can cause an endless loop, and a test worker that is left behind keeps running until Node is out of memory. In Python (Linux and macOS only, Windows has no process groups of this kind):

```python
import os, signal, subprocess

p = subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.PIPE, text=True)
try:
    out, _ = p.communicate(timeout=60)
except subprocess.TimeoutExpired:
    try:
        os.killpg(p.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass  # the group has already exited
    p.wait()
```

## 3. Commit and push

- One conventional commit subject, for example `feat(api): …`. The body says what and why, then `Closes #<N>` and the attribution line.
- `git push -u origin <branch>`. The guard hook blocks force-push and pushing to `main`.

## 4. Open the PR

Write the body to a file in the scratchpad from `.github/pull_request_template.md`:
- `Closes #<N>` and a short summary;
- the Definition of Done: tick what was done, strike through what does not apply;
- Verification: the local results and the mutation check, with "CI: pending" for now;
- Not verified: be honest and specific. The Auto-merge policy reads the whole section, so the attribution footer goes after a `---` line below it.

Then:

```bash
gh pr create --title "<conventional subject>" --body-file <file> --base main \
  --label <same labels as the issue> --milestone "<same milestone>"
```

Always use `--body-file` (or `gh pr edit --body-file`) for long text, never an inline body.

## 5. Wait for CI and record it

```bash
node scripts/github/ci-report.js [pr-number]
```

It waits for every workflow run on the head commit, including the AI review. It prints a Markdown block with the job results, the per-suite test counts from the CI log ("tests actually ran") and any open code-scanning alerts. It exits with 1 if anything failed or a test job had no test summary.

- If CI or tests fail, read the failing log (`gh run view <id> --log-failed`), fix the problem, push again and repeat step 5.
- If the AI review blocks, that is a request for rework: read its comment (`gh pr view <N> --comments`), fix every blocking item, run the local checks again, push and repeat step 5. Do not ask the owner first.
- Stop the loop and hand over to the owner when the AI review has blocked three times in a row, or when you think a blocking item is wrong: explain in a PR comment (`--body-file`) what was blocked and why you stopped, then add the `hold` label.
- If everything passes, put its output into Verification in the body file and run `gh pr edit <N> --body-file <file>`.

## 6. Report to the owner

Give the PR link, the CI result with the test counts, what was not verified, the AI review rounds, and the auto-merge decision (the "Auto-merge policy" comment, or the `needs-owner` label). A PR on AI-gated paths only (migrations, root manifests, the contract, the roadmap) is merged by GitHub once the AI review passes; only owner-only paths, `hold` or something not verified need the owner. After the merge (whether automatic or by the owner): `git switch main && git pull --ff-only`, delete the local branch, and start the next issue with `/start-issue`.
