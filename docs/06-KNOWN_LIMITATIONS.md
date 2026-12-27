# DevPilot: known limitations

What the MVP does not do, or does with a catch. Features that are out of the MVP by design (calling AI providers, workflows, live prices, GitHub sync and others) are listed in the [`README`](../README.md#mvp-boundary) and never appear as working.

## Installation

- **One computer, one user.** DevPilot opens only on the computer it is installed on, without sign-in. Whoever can use your system account can read the data ([ADR-003](adr/ADR-003-hosting.md)).
- **Sign-in is not ready for the internet.** The Supabase sign-in is in the code and covered by tests, but it has never run against a real Supabase project. Check that before any deployment other machines can reach.
- **No autostart.** DevPilot runs until its terminal is closed ([start and stop](05-LOCAL_INSTALLATION.md#start-and-stop)). It cannot run at the same time as `pnpm dev`, which uses the same ports.
- **Backups are not encrypted,** and a copy outside the computer exists only if you make one ([backups](05-LOCAL_INSTALLATION.md#backups)).

## Data

- **Only tasks can be deleted,** for good and one at a time; their runs stay. A task that is already archived can be deleted only through the API. Projects and documents can be archived, and agent profiles and AI tools disabled. AI providers and models can only be edited.
- **Only projects can be restored.** An archived task or document leaves every list and the search. It is still in the database and opens by its ID through the API, but the app cannot bring it back (contract G-06).
- **The last save wins.** If a record is edited in two tabs, the later save replaces the same fields of the earlier one without a warning. Documents have no version history.
- **No export** except the database dumps.

## Screens

- **Search matches whole words and beginnings of words,** not the middle of a word: `pilot` does not find `DevPilot`. It does not know word forms, and it does not look into the instructions of agent profiles.
- **"Overdue" can differ for a few hours.** The mark on a task follows the date of your computer, but My Focus sorts by the UTC date (contract G-02). Around midnight a task can be marked overdue and not be sorted first yet, or the other way round.

## GitHub

- **A look, not a copy.** The project page shows up to five open pull requests, issues and commits, as GitHub gives them at that moment ([ADR-006](adr/ADR-006-github-read-access.md)). Nothing is stored, the search does not find them, and DevPilot never writes to GitHub.
- **Refresh can repeat the same data for up to a minute,** to save GitHub's request limit. The panel shows when the data was loaded.
- **Without a token** only public repositories work, and GitHub allows about 15 loadings per hour ([token](05-LOCAL_INSTALLATION.md#settings)).
- **`github.com` only.** Addresses of GitHub Enterprise and other hosts stay plain links.

## Jira

- **A copy, not a link between the two.** The import fills in the form of a new task once ([ADR-007](adr/ADR-007-jira-task-import.md)). Later changes in Jira do not reach the task, and DevPilot never writes to Jira.
- **One issue at a time, Jira Cloud only.** Comments, attachments, subtasks, people and custom fields are not taken. Pictures and macros of the description are left out; the form names what is missing.
- **An earlier import is recognized by the address of the issue.** After the issue moved to another project, or when the task is archived, there is no warning and no question before saving. The same holds for a task created after the import was opened, for example in another tab.

## Agent runs

- **Files only.** The agent reads and changes files of one project. It cannot run commands or tests, asks no questions, and a finished run cannot be continued. Runs need Linux and Claude Code signed in with a subscription ([worker](../apps/worker/README.md#run)).
- **A run needs a clean folder.** Commit or stash before each run. DevPilot commits the changes of a run only when you ask for it on its page, and never pushes or reverts.
- **A commit takes all changes of a run or none,** without the files that Git ignores. It is refused when anything changed after the run. Your Git hooks and commit signing do not run, so run your checks yourself. Runs whose changes were not shown in full, and runs from before this feature, have no button.
- **A suggested commit message costs a second call.** After every run with changes that can be committed, Claude Code writes a message from the diff. This sends the diff (without ignored files and the content of closed ones), the request, the title of the task and the last ten commit subjects to Anthropic, and uses a little of your plan limit, also when you never commit. It cannot be turned off. The next run waits for it, up to about a minute. The message can be wrong, and a long diff is shortened for it: read it before you commit.
- **The mark "Runs later" goes by file names.** It names common build files, CI workflows, hooks, scripts and folders of installed code. A file without the mark can run too, and DevPilot does not know which files Git ignores: read the changes before you run anything ([remaining risks](research/worker-security-review.md#remaining-risks)).
- **Your own edits during a run can appear as the agent's.** The list of changed files ends at 1,000 files and the diff at 500,000 characters; the page says so when that happens.
- **Runs with several agents start through the API only.** The page of such a run shows its steps, but not yet which agent did each one. "Read only" limits an agent and not the run: its report can lead the main agent to have another one change files. Agents are told to work one after another, but they may work at the same time. Such a run uses more of the plan limit ([probe](research/claude-code-orchestrator.md)).
- **The list of runs does not update by itself.** Use Refresh, or open the run: its page follows it.
- **A cancel from another tab** is shown as "Cancelling" only after a reload, or when the run has stopped.
- **Runs cannot be edited or deleted,** and the search does not find them.

## Accessibility and browsers

- **Tested in Chromium only,** by automated checks (axe-core WCAG A and AA rules, keyboard, focus, widths down to 800 px). Firefox, Safari and screen readers have not been tried. There is no phone layout.
- **Focus is lost when a list reloads.** After a record is saved in a side panel, or archived from a list, the rows are drawn again, and the row you came from does not keep the keyboard focus.
- **Overview counts have a different spoken name.** A link that shows "3 Open tasks" is announced as "Open tasks: 3", so a voice command that repeats the visible text may not find it. The axe rule for this, `label-content-name-mismatch` (experimental), is therefore off in `e2e/accessibility.spec.js`.
