---
name: start-issue
description: Start work on a DevPilot GitHub issue - check it is open and unblocked, set Project "DevPilot MVP" Status to In Progress and Slice, link it to its slice epic, and create the issue branch from an up-to-date main. Use when the owner says to start, take or begin an issue (for example "начинай #10", "бери #13").
argument-hint: <issue-number> [--branch <name>]
---

# Start an issue

1. Make sure the previous issue is finished: its PR is merged (`gh pr view <N> --json state`), `main` is synced and the merged branch is deleted locally. If a PR is still open, stop and tell the owner.
2. Read the issue (`gh issue view <N>`) and the parts of `ROADMAP.md` and the documents it points to. If the issue depends on a decision gate that is not closed, stop and ask.
3. Dry run first, to see what will change:

   ```bash
   node scripts/github/start-issue.js <N> --dry-run
   ```

   If it fails because the issue is closed or blocked, or the working tree is dirty, report that to the owner and stop. Do not work around it.
4. Run it for real. Pass `--branch <type>/<N>-<slug>` only if the derived name is misleading:

   ```bash
   node scripts/github/start-issue.js <N>
   ```

   The script sets Status = In Progress and Slice from the `slice:*` label, links the issue to its `S<k> — … (epic)` if it has no parent, then switches to `main`, pulls, and creates the branch.
5. Tell the owner in one or two lines: the issue, the branch, and the plan for the change. If the plan changes an accepted decision (D-xxx, an ADR, the API contract), ask before writing code.
