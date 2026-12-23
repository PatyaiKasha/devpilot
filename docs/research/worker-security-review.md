# Security review of the worker

**Date:** 23 December 2026 (issue #178)  
**Decision it supports:** ADR-005 (D-016), "Conditions before the worker is used on real projects"  
**Scope:** `apps/worker` as merged in PR #177, on Linux with Git 2.56.1 and Claude Code 2.1.355. The code was read, and each suspicion was tried in throwaway projects.

## Fixed

| Finding | Fix |
|---|---|
| **A script changed by the agent could run.** A Git filter configured as a script of the project (`filter.x.clean = ./clean.sh`) ran while the diff was read. With `include.path`, a project file can also define such a filter. | All filters are off for the worker's Git commands, except the standard ones of Git LFS |
| **A file named `git` in the project could run.** When every folder of `PATH` was inside `PROJECT_ROOTS`, `PATH` became empty, which means the current folder | `PATH` is then a place without programs, and the run fails |
| **`CLAUDE_CODE_PATH` could point into `PROJECT_ROOTS`** | The worker refuses to start, also when the path is a symbolic link |
| **Written files were missing from the changes:** ignored files (also after an edit of `.gitignore`), files of an ignored inner repository, and files marked `assume-unchanged` or `skip-worktree` | Every file that the events name as edited or written is compared, whatever Git's settings say |
| **Edits in a submodule were not shown at all** | A project with submodules is refused before the agent starts |
| **Settings in an included project file could hide content** (`core.attributesFile`, `core.bigFileThreshold`) | Both are fixed for the worker's Git commands |
| **After a hard crash of the worker, the agent went on.** The real CLI finished all 8 files of its task without a worker, a time limit or a way to cancel | The kernel kills the CLI when the worker dies (`setpriv --pdeathsig`, util-linux) |
| **The CLI kept a session file** with what the agent had read, outside DevPilot and its backups | `--no-session-persistence`. The probe of the file rules was repeated with it |

## Checked, no change needed

- **Environment and sign-in:** an allowlist without vendor keys or DevPilot settings; only `AUTH_ADAPTER=local`; a run with an API key stops at the first message.
- **Logs and failure messages** hold IDs, codes and our own texts, never CLI output or account details.
- **Hooks, `core.fsmonitor`, external diff and text conversion programs** of a repository do not start.
- **Symbolic links** do not lead the agent, or the worker's comparison, outside the project.

## Remaining risks

- **Files that run later.** The agent can change `package.json`, `Makefile`, `.github/workflows/` and ignored files such as those in `node_modules/`. Read the changes before running anything. The page of a run marks such files by name (issue #182); the list of names cannot be complete.
- **Secrets under ordinary names** can be read and go to the vendor (ADR-005, addition). If the agent writes such a file, its content is also stored in the diff, and so in the database and its backups, even when Git ignores the file.
- **The owner's own edits can appear as the agent's:** those in an ignored or marked file that the agent also wrote, and those made during a run.
- **A write that is interrupted** by a stop or a crash may have no event. If Git ignores that file, it is not shown.
- **The list of changed files ends at 1,000.** The diff has the rest, or says that it was cut.
- **Filters other than Git LFS** (`git-crypt`, for example) are off, so Git may report such a project as not clean, and a run does not start.
- **The rules for files are those of the CLI,** not a sandbox of the operating system. An error in the CLI could break them.
