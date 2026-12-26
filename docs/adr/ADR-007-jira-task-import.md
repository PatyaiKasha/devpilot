# ADR-007 — Import of a task from Jira: one issue, read-only, on request

**Status:** Accepted  
**Date:** 26 December 2026  
**Decided by:** project owner (issue #205)  
**Recorded as:** D-023  
**Amended:** 26 December 2026, confirmation of a repeated import (issue #214, D-024)  
**Builds on:** ADR-003 (local, one user), ADR-006 (the first live integration)  
**Affects:** `04-API_CONTRACTS.md` §2, §7.2, §7.11, §8.2 and §10; `ROADMAP.md` §1 and §7; `apps/api/src/modules/jira/`; the `tasks` table

## Context

The owner plans work in Jira and copies titles and descriptions into DevPilot by hand. D-017 keeps live integrations out of the application, and ADR-006 made one exception, for GitHub. This is the second one.

## Decision

1. **Jira is an exception to D-017**, limited to this ADR: reading one issue when the owner asks for it, by its key or link.
2. **Jira Cloud only,** on an address `https://<name>.atlassian.net`. Jira Data Center signs in differently.
3. **An API token with scopes.** Atlassian recommends it as more secure, and it can be limited to reading (`read:jira-work`). Such a token works through `https://api.atlassian.com/ex/jira/{cloudId}`, not through the address of the site, so the cloud ID is a setting too.
4. **The import fills in the form of a new task.** Nothing is saved until the owner saves the task. The text comes from other people and reaches an agent when the task is used in a run, so the owner reads it first.
5. **Taken:** title, description, priority, due date and labels. The status is `todo` and the owner chooses the project. Comments, attachments, subtasks, people and custom fields are not taken. What was cut, replaced or left out is said in the form.
6. **`jiraUrl`, a new nullable field of a task,** holds the address of the issue. It is set when the task is created and cannot be changed. The form warns when a task that is not archived already has it. A second import is allowed. (Confirmation on save: see the addition below.)
7. **The task is an independent copy.** There is no synchronization, and DevPilot never writes to Jira.

## Addition: confirmation of a repeated import

26 December 2026, issue #214, D-024. In the first real use a warning above the form was not enough: the owner created a second task without wanting one.

- When the import found an earlier task, **Create task** asks before it saves. The question names that task and offers to open it, to create another task, or to go back to the form.
- The form is checked first, so the question is only about a form that can be saved. The warning above the form stays.
- The earlier task is the one found at the moment of the import. A task created after that, for example in another tab, is not noticed.
- Only the web application asks. The API, the contract and the database do not change: `POST /tasks` still accepts a second task with the same `jiraUrl`.
- Not chosen: refusing a second import. It can be intended, for example to split an issue into two tasks.

## Conditions

- The site, the cloud ID, the account email and the token are settings of the API process only (`DEVPILOT_JIRA_*`). They are never in the database, the backups, a log or an error message. The browser gets the address of an issue and, when settings are missing, their names. `pnpm local:start` does not pass them to the web app or the worker.
- The API calls `https://api.atlassian.com` only, and follows no redirect. A pasted link gives the issue key and never the address to call; a link to another site is refused without a request.
- An answer has a time limit (8 s) and a size limit (2 MB).
- Missing settings, or a failure of Jira, do not affect the rest of DevPilot.

## Options not chosen

- **A token without scopes.** One setting less, but it has every right of the account, writing included.
- **A line in the description instead of a field.** It needs no migration, but cannot reliably find an earlier import.
- **REST API v2.** Its description is Jira's own wiki markup. The document format of v3 is structured, so what has no Markdown form can be named.
- **OAuth.** It needs a registered application and a callback address: too much for one user on one computer (as in ADR-006).
- **Synchronization, importing several issues, writing to Jira.** Each needs rules for conflicts and a new decision.

## Consequences

- Atlassian sees the address of the computer and which issues are read. Without the settings nothing is sent.
- A token expires after at most 365 days. The dialog then says that Jira refused the access.
- When an issue moves to another project in Jira, its key and address change, so an earlier import under the old key is not recognized. The same happens when the site is renamed.
- The settings belong to the installation, not to a user: whoever can use this API can read the issues that the token can. An installation for several users needs a new decision.
