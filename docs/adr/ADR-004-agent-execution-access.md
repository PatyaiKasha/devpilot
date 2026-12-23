# ADR-004 — How DevPilot gets access to agents: local CLIs on the owner's subscription

**Status:** Accepted  
**Date:** 23 December 2026  
**Decided by:** project owner (issue #158)  
**Recorded as:** D-015  
**Affects:** `ROADMAP.md` §7 (post-MVP order); `02-MVP_IMPLEMENTATION_PLAN.md` §13; `03-BACKEND_ARCHITECTURE.md` §12 and §19; a later contract change for executions

## Context

Agent profiles, tools and models are configuration only (D-004). The first post-MVP step that runs an agent is the execution foundation (ROADMAP §7): a worker, a queue and one adapter. Before it is designed, one question needs an answer: does DevPilot pay for agents through an **API key** (per token), or use the **subscription** the owner already has?

DevPilot has one user and runs only on that user's computer (D-013, D-014). Vendors treat this differently from a hosted product that signs in other people.

## Findings (official pages, read on 23 December 2026)

| | Claude Code | Codex | Antigravity | Cursor (now Grok Build) | Devin |
|---|---|---|---|---|---|
| Local non-interactive run | `claude -p` | `codex exec`, SDK, app-server | `agy -p` | `cursor-agent -p` | `devin -p` |
| Machine-readable output | `json`, `stream-json` | `--json` (JSON Lines) | `json`, `stream-json`, JSON Schema | `json`, `stream-json` | no output-format flag; `--export` to a file |
| Resume | yes | yes | yes | yes | yes |
| Runs on the subscription | Yes, stated: draws from the plan limits | Yes: saved ChatGPT login is reused and shares the plan allowance | Yes: the cached Google sign-in is used, with the quota of the personal plan (Free, Pro, Ultra) | SDK: a user API key bills to the user's plan. Not stated for the CLI | Yes, the CLI shares the plan quota |
| Do the terms allow this use? | **Yes, as we read them**, with conditions | **Yes**, though an API key is recommended for automation | **Yes, stated explicitly**, the clearest of the five | **Unclear, possibly prohibited** | **Not addressed** |

**Claude Code.** Subscription login is for "ordinary use of Claude Code". Third-party developers may not offer Claude.ai login in their apps, route requests through plan credentials on behalf of their users, or collect or store the tokens; developers building products should use API keys. The same page says this does not prevent an end user from signing in to the *unmodified* Claude Code binary with their own subscription. A separate credit for `claude -p` and the Agent SDK was announced for June 2026 and paused, so both still draw from the plan limits. [Legal][cc-legal], [billing][cc-billing], [headless][cc-headless]

**Codex.** OpenAI documents ChatGPT plan usage for "open-source and locally hosted apps" (a preview), including through the Codex app-server. For `codex exec`, API keys are "the recommended default for automation", but this is a recommendation: saved ChatGPT login works. [Plan usage][cx-plan], [authentication][cx-auth], [non-interactive mode][cx-exec]

**Antigravity.** The terms permit "running the unmodified Antigravity harness through its supported interfaces", including "calling it as a tool or subagent from another harness" and "using the Antigravity CLI in headless mode". They prohibit using its OAuth tokens in other software, using it as a raw model proxy, and sharing an account. Google Workspace subscriptions do not include Antigravity usage. Two drawbacks:

- **Reliability.** Users report that `agy -p` can hang until its timeout although the model has answered. The issue was closed as obsolete in September 2026, then reported again up to version 1.4.10. We have not tested the current version.
- **Privacy.** On personal plans, interactions are used to improve Google products and may be seen by reviewers unless this is turned off in the settings.

[Terms][ag-terms], [FAQ][ag-faq], [plans][ag-plans], [headless][ag-headless], [hang report][ag-issue]

**Cursor.** The Acceptable Use Policy (11 August 2026) prohibits "accessing the Service through automated or non-human means, whether through a bot, script, or otherwise". The clause is in a list about misuse, and the vendor itself ships a print mode for scripts, so the two conflict. The product documentation has moved to Grok Build, whose documented command differs from `cursor-agent`. [Policy][cu-aup], [SDK][cu-sdk]

**Devin.** Pro and Max quotas cover the CLI. The terms grant access for "internal business purposes" and do not mention a personal app that starts the CLI. We found no statement that Pro or Max includes the Devin API. [Billing][dv-billing], [CLI][dv-cli], [terms][dv-terms]

This is our reading of public pages, not legal advice or a confirmation from any vendor.

## Decision

**DevPilot starts the vendor's official, unmodified CLI on the owner's computer, and the CLI uses its own sign-in.** An API key is a possible later adapter, not the first one.

1. **Claude Code is the first adapter.** Its terms fit, its output is structured, and this repository already has its instructions, skills and hooks.
2. **Codex is the second**, and the fallback if Anthropic's terms or billing change.
3. **Antigravity is the third.** Its terms are the clearest, but a test must first show that `agy -p` finishes reliably when another process starts it, and the owner must turn off the use of interactions for product improvement.
4. **Cursor and Devin stay catalog entries.** Cursor needs a written answer from the vendor first. Devin needs structured output and clearer terms.

The execution foundation is the first step after the MVP, ahead of releases 1.1–1.3, which it used to follow.

### Conditions

1. **DevPilot never handles vendor credentials.** It does not read, store, copy or log tokens, and it has no vendor sign-in screen. The owner signs in through the CLI itself.
2. **One owner, one computer.** Subscription adapters run only with the `local` auth adapter (ADR-003). Any hosted or multi-user DevPilot needs API keys and a new decision.
3. **No silent switch to paid usage.** `claude -p` always prefers `ANTHROPIC_API_KEY` over the subscription. The worker starts each CLI without vendor API key variables, and the run fails if the CLI is not signed in. Paid overage stays off in the CLI's own settings (for example, AI credits in Antigravity).
4. **Runs are started by the owner**, one at a time at first. Plan limits assume ordinary individual use. Schedules and parallel runs are a separate decision.
5. **Least permissions.** Every run has a chosen project directory, an explicit list of allowed tools and a timeout, and can be cancelled. Modes that skip all permission checks are never used. Prompts are passed as arguments or stdin, never through a shell string.
6. **Limits are a normal outcome.** Reaching a plan limit is its own error, with no automatic retry.
7. **Terms are checked again** when implementation starts and when an adapter's CLI has a major update.

## Options not chosen

- **API key first.** The clearest terms and the most predictable, but it adds a cost per token on top of the subscription and a secret to store. A plain model API would also leave file editing, commands and permissions for DevPilot to build.
- **Calling vendor APIs with tokens taken from a CLI's login.** Prohibited by Anthropic, and fragile everywhere.
- **All five CLIs at once.** Five output formats and five sets of terms before the first one has proved useful.

## Consequences

- No extra cost within the plan limits, but DevPilot runs share those limits with the owner's interactive work.
- The adapter depends on CLI behaviour that changes. A known case: Claude Code's `--bare` mode ignores the subscription login, and the documentation says it will become the default for `-p`.
- The generic `generate` / `stream` interface in architecture §12.1 does not fit a CLI that runs its own agent loop. An agent adapter (start, events, resume, cancel) is needed beside it.
- The API gains the ability to run commands on the computer. The loopback, `Host` and `Origin` checks of ADR-003 become more important and need a new security review.
- The MVP boundary does not change: this ADR adds no feature. Implementation starts with a contract change.

[cc-legal]: https://code.claude.com/docs/en/legal-and-compliance
[cc-billing]: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
[cc-headless]: https://code.claude.com/docs/en/headless
[cx-plan]: https://developers.openai.com/siwc/token-sharing-open-source
[cx-auth]: https://learn.chatgpt.com/docs/auth
[cx-exec]: https://learn.chatgpt.com/docs/non-interactive-mode
[ag-terms]: https://antigravity.google/terms
[ag-faq]: https://antigravity.google/docs/faq
[ag-plans]: https://antigravity.google/docs/plans
[ag-headless]: https://antigravity.google/docs/cli/headless
[ag-issue]: https://github.com/google-antigravity/antigravity-cli/issues/318
[cu-aup]: https://cursor.com/acceptable-use-policy
[cu-sdk]: https://docs.grok.com/build/agents-window/sdk/typescript
[dv-billing]: https://docs.devin.ai/admin/billing/self-serve
[dv-cli]: https://docs.devin.ai/cli/reference/commands
[dv-terms]: https://cognition.com/terms-of-service
