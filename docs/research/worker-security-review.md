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

## Commit on request (issue #187)

Since D-018 the worker can write to the repository of a project: one commit, when the owner asks for it on the page of a run. Reviewed on 23 December 2026 with Git 2.56.1.

- **What is committed is what was shown.** The tree of the changes is stored when the run ends and built again before the commit. If it differs, `HEAD` moved, or something else is staged, nothing is committed. No commit is possible when the diff or the list of files was cut.
- **No program of the project starts.** The commit is made with `git commit-tree` and `git update-ref`, not `git commit`. Tests put a script into every hook that could run, the editor, the signing program and `core.fsmonitor`, and check that none left a trace. A project with a filter other than Git LFS is refused.
- **Found on the way and fixed:** newer versions of Git start hooks that are named in the configuration (`hook.<name>.command`), and `core.hooksPath` does not turn them off. Reading the changes of a run could start one (`post-index-change`), and with `include.path` a project file can define it. The worker now disables each of them.
- **The API runs no Git command.** It stores the request, under the same checks of `Host` and `Origin` as every other endpoint. Whoever can use the API of the local installation can ask for a commit, but not choose its content.
- **A crash leaves no commit or exactly one.** The hash is stored before the branch moves, and the next worker looks for it.
- **Not covered:** checks in a `pre-commit` hook do not run, and the commit is not signed. An agent can edit a project file that the Git settings include (`include.path`), and so change the author name; the edit is part of the diff.

## Suggested commit message (issue #210)

Since D-022 the worker calls Claude Code a second time after a run, to suggest a commit message. Reviewed on 26 December 2026 with Claude Code 2.1.355.

- **The call cannot read or change files.** It has no tools, and it is stopped if its first message shows any. The CLI replaces `@file` in a prompt with the content of the file even then, and a diff can hold such a text. This was found with the real CLI. The call starts in an empty temporary folder and with a rule against reading; each of the two is enough alone ([probe](claude-code-file-rules.md#the-call-without-tools-issue-210)).
- **What is sent:** the diff of exactly the files a commit would contain, so nothing that Git ignores. The content of files that are closed to the agent is left out too, because the owner may have made one during the run. Also the names of the changed files, the request, the title of the task and the last ten commit subjects.
- **Instructions inside the diff** can change the wording of the suggestion and nothing else. The owner reads it in a text field. Control and invisible characters and trailers such as `Co-authored-by` are removed.
- **The run is stored first.** An error, a timeout, a crash or a shutdown during the call leaves the run and its changes as they are. The CLI ends with the worker, as in a run.
- **The same rules as for a run:** an allowlisted environment without vendor keys, no saved session, no CLI output in the logs.
- **No program of the project starts.** Reading the last commit subjects could start the program that checks signatures (`log.showSignature`); this is off, and tested.
- **Not covered:** a misleading suggestion. A changed file can ask for a harmless-sounding message, so the diff is what to review.

## Formatted result (issue #191)

Since 24 December 2026 the page of a run formats the final answer of the agent. The answer is untrusted: it can repeat what the agent has read, and a file of the project can tell the agent what to write.

- **Nothing is requested.** An image address would make the browser send a request without a click, and the address can carry what the agent has read. Images are never loaded; their source stays visible as text.
- **Nothing can be opened.** Links are text, followed by the full address, so a link cannot pretend to lead somewhere else.
- **Nothing runs or disappears.** Only an allowlist of Markdown is formatted. Raw HTML, comments included, and all other markup are shown as source.
- **Hidden characters** are spelled out before and after parsing, because Markdown can also write them as an entity (`&#x202E;`).
- **An answer cannot block the page.** Some Markdown takes very long to parse (nested lists on one line, unclosed emphasis, a wide table with many short rows). Answers beyond fixed limits are shown as they were written.
- **Not covered:** the language after the opening fence of a code block is not shown.

## Remaining risks

- **Files that run later.** The agent can change `package.json`, `Makefile`, `.github/workflows/` and ignored files such as those in `node_modules/`. Read the changes before running anything. The page of a run marks such files by name (issue #182); the list of names cannot be complete.
- **Secrets under ordinary names** can be read and go to the vendor (ADR-005, addition). If the agent writes such a file, its content is also stored in the diff, and so in the database and its backups, even when Git ignores the file.
- **The owner's own edits can appear as the agent's:** those in an ignored or marked file that the agent also wrote, and those made during a run.
- **A write that is interrupted** by a stop or a crash may have no event. If Git ignores that file, it is not shown.
- **The list of changed files ends at 1,000.** The diff has the rest, or says that it was cut.
- **Filters other than Git LFS** (`git-crypt`, for example) are off, so Git may report such a project as not clean, and a run does not start.
- **The rules for files are those of the CLI,** not a sandbox of the operating system. An error in the CLI could break them.
