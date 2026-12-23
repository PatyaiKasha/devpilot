# Probe: running Claude Code from a Node process

**Date:** 23 December 2026 (issue #160)  
**Decision it supports:** ADR-004 (D-015)  
**Setup:** Claude Code 2.1.355 on Linux, a Pro subscription sign-in, the `haiku` model, throwaway project directories. A Node script started `claude -p --output-format stream-json --verbose --setting-sources "" --strict-mcp-config` with a short list of environment variables and the prompt on stdin.

This is a record of observed behaviour, not a contract. Each scenario was run once. Repeat the checks when the adapter is built and after a major CLI update.

## Answers

| Question | Answer |
|---|---|
| Does a run use the subscription? | **Yes**, when vendor key variables are not passed on. |
| Can a program follow a run? | **Yes.** One JSON object per line, no unparsable lines. |
| Do cancellation and a timeout stop everything? | **SIGTERM and SIGINT do. SIGKILL does not**: the running command survives. |
| Are tools and the project directory enforced? | **For the CLI's own tools and simple commands. Not for what an allowed command does.** |
| Can the owner approve an action during a run? | **Yes**, through messages on stdin and stdout. |
| Can a run be continued? | **Yes**, after a normal end and after SIGTERM, with the same session ID. |

## Details

### Sign-in

- With an invalid `ANTHROPIC_API_KEY` set, the CLI used the key instead of the subscription, reported `apiKeySource: "ANTHROPIC_API_KEY"` and failed with status 401.
- `apiKeySource` is `"none"` both on the subscription **and** when nobody is signed in, so it only proves that no key is used. `claude auth status` prints JSON with `loggedIn`, `authMethod` and `subscriptionType`, and suits a check before a run. Its output also contains account details, which must not be stored or logged.
- Signed-in runs emitted `rate_limit_event` with the state of the five-hour and weekly limits, their reset times, and `isUsingOverage`.
- `total_cost_usd` is filled in on a subscription too. It is not a charge and must not be shown as one.

### Events and errors

- A normal run: `system:init` → `assistant` / `user` (tool calls and results) → `result`. `system:permission_denied`, `system:task_started`, `system:task_notification` and `system:thinking_tokens` can appear in between.
- **`result.subtype` is not the outcome.** A failed sign-in gives `subtype: "success"` with `is_error: true` and `terminal_reason: "api_error"`.
- **The exit code is not the outcome either.** SIGINT ended with code 0 and `result:error_during_execution`; SIGTERM ended with code 143 and **no** `result` event.

### Stopping

A run was stopped while its Bash tool was executing `sleep`.

| Signal | Sent to | CLI stopped after | Was `sleep` still running? |
|---|---|---|---|
| SIGINT | CLI process | 0.75 s | no |
| SIGTERM | CLI process | 0.76 s | no |
| SIGKILL | CLI process | at once | **yes** |
| SIGKILL | process group of the CLI | at once | **yes**: the command has its own process group |
| SIGKILL | every descendant, listed before the kill | at once | no |

The same orphan can be expected if the CLI crashes or is killed by the system.

### Permissions

With `--tools Read,Write,Bash` and only `Bash(git --version)` allowed:

| Action | `dontAsk` | `acceptEdits` with `--permission-prompts none` |
|---|---|---|
| Read a file outside the project | denied | denied |
| Write a file in the project | denied | **done** |
| Write a file outside the project | denied | denied |
| `touch` a file outside the project | denied | denied |
| `git --version` | done | done |

- Denied actions did not stop the run. They are listed in `result.permission_denials`, and the files were checked on disk.
- **An allowed command is not contained.** With `Bash(node build.js)` allowed, the script wrote a file outside the project directory.

### Approval

With `--input-format stream-json --permission-prompt-tool stdio`, the CLI sent a `control_request` (`can_use_tool`, with the tool name, input and description) and waited. The script allowed one write and denied another, and both answers were respected. This is a low-level protocol whose documentation and stability we did not check. The Agent SDK wraps the same capability and is the alternative.

## Consequences for the execution contract

1. **Status comes from several signals:** the `result` event with `is_error` and `terminal_reason`, the exit, and whether DevPilot asked for the stop. No `result` event means failed, or cancelled if a stop was requested.
2. **Stop in two steps:** SIGTERM, a short wait, then SIGKILL to every descendant listed beforehand. When the worker starts, it looks for processes left by an earlier crash.
3. **Separate errors** for: not signed in, a vendor key in use, plan limit reached, denied actions, timeout, and a CLI that is missing or too old.
4. **Environment by allowlist**, not by removing known variables. Check the sign-in before a run and refuse to start if `apiKeySource` is not `"none"`.
5. **The project directory is a rule, not a sandbox.** The first version should allow reading and editing in the project, and no commands that run project code (`node`, `pnpm test`), unless an operating-system sandbox is added.
6. **Approval fits the design** (`waiting-for-approval` in architecture §12.2).
7. **Events are translated** into DevPilot's own types. Raw events contain local paths and file contents, and thinking is never stored (architecture §12.4).
8. **The CLI keeps its own session files**, outside the DevPilot database and its backups. Resuming works only while they exist.

## Still open

- Reaching a plan limit: the event and the error were not observed.
- A timeout was not run separately. It would use the same signals.
- Long runs, parallel runs, subagents, MCP servers and other models.
- Whether the CLI's own sandbox contains allowed commands.
- Direct CLI or Agent SDK: to be chosen with the contract.
