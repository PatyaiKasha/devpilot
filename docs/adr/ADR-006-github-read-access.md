# ADR-006 — GitHub on the project page: read-only, on request, with an optional token

**Status:** Accepted  
**Date:** 24 December 2026  
**Decided by:** project owner (issue #207)  
**Recorded as:** D-021  
**Builds on:** ADR-003 (local, one user)  
**Affects:** `04-API_CONTRACTS.md` §2, §7.10, §8.1 and §10; `ROADMAP.md` §1 and §7; `apps/api/src/modules/github/`

## Context

A project stores the address of its repository, and nothing more is known about it. D-017 keeps live integrations out of the application, and the roadmap placed the GitHub read integration (MVP plan, release 1.2) after workflow templates and session records. The owner wants to see the state of a repository without leaving DevPilot, and asked for GitHub first.

## Decision

1. **GitHub is an exception to D-017**, limited to this ADR. It comes before session records (#189) and the import of tasks from Jira (#205).
2. **A panel on the project page**, for projects whose `repositoryUrl` is on `github.com`: open pull requests, open issues and the latest commits, with the time of loading.
3. **Read-only and on request.** DevPilot asks GitHub when the panel is opened or refreshed. There is no synchronization, nothing is stored in the database, and nothing is written to GitHub. The API keeps an answer in memory for up to a minute, to save the request limit.
4. **The token is optional.** Public repositories work without one, within GitHub's limit of 60 requests per hour (one loading takes four). For private repositories and a higher limit the owner creates a fine-grained, read-only token and puts it into the env file as `DEVPILOT_GITHUB_TOKEN`.

## Conditions

- The token is a setting of the API process only. It is never in the database, the backups, the browser, a response, a log or an error message. `pnpm local:start` does not pass it to the web app or the worker.
- The API calls `https://api.github.com` only. The project's address gives the owner and the name of the repository, never the address to call, and a redirect to another host is not followed.
- Text from GitHub is written by other people. It is shown as plain text, and links are built by DevPilot and lead to `https://github.com` only. It does not reach an agent.
- A list that GitHub does not give is shown as unavailable, never as empty. A failure of GitHub does not affect the rest of the page.

## Options not chosen

- **Import of issues into tasks.** Useful, but needs a migration and rules for copies. It can come later, together with the import from Jira.
- **The sign-in of the `gh` command.** Nothing to create, but that token usually has wider rights than reading, and DevPilot would depend on an installed program.
- **`GITHUB_TOKEN` as the name of the setting.** Shells and CI often have it, with wider rights, and DevPilot would use it without being asked.
- **OAuth or a GitHub App.** They need a registered application and a callback address. That is too much for one user on one computer.
- **Storing the data and synchronizing it.** It would work offline, but needs a schedule, a state and a migration, and would show old data as if it were current.

## Consequences

- DevPilot makes requests to the internet from the API for the first time in a local installation. GitHub sees the address of the computer and which repositories are asked for. Without a GitHub address in a project nothing is sent.
- The token belongs to the installation, not to a user: whoever can use this API sees what the token can read. An installation for several users needs a new decision.
- A fine-grained token expires. The panel then says that GitHub refused the access.
- GitHub Enterprise and other hosts are not supported: their addresses stay plain links.
