# ADR-008 — Orchestrated runs: one agent starts others inside a run

**Status:** Accepted; the API and the worker are built (#231), the screens are not  
**Date:** 27 December 2026  
**Decided by:** project owner (issue #224, O-01…O-08)  
**Recorded as:** D-026  
**Builds on:** ADR-004 (the vendor's CLI on the owner's subscription), ADR-005 (files only, one run at a time)  
**Affects:** `04-API_CONTRACTS.md` §2, §7.8 and §8.10 (with the contract change); `ROADMAP.md` §1 and §7; `apps/worker`; the `agent_executions` and `execution_events` tables

## Context

A run has one agent. To plan, implement and review a change, the owner starts three runs by hand and copies the result of each into the next. The owner asked for an agent that manages the others and starts them when they are needed.

Orchestration is outside the MVP boundary (D-004, D-017), and ADR-005 describes a run of one agent. A probe (`docs/research/claude-code-orchestrator.md`) showed that the file rules of ADR-005 also hold for agents that another agent starts.

## Decision

1. **Inside one run.** The worker starts Claude Code once. The orchestrator is its main agent, and the chosen profiles are its subagents. The clean working tree, the diff, the commit, cancelling and the time limit stay those of a run.
2. **The orchestrator is an ordinary agent profile.** A run becomes orchestrated when the owner adds agents to it; without them it works as before. A starter profile "Orchestrator" is added.
3. **Only chosen agents.** The owner ticks 1 to 6 enabled profiles for the run. The orchestrator decides which of them to use, how often and in which order. They cannot start others.
4. **The orchestrator cannot change files.** For each added agent the owner chooses "can edit" or "read only".
5. **Limits.** One time limit for the whole run: 30 minutes by default, 60 at most. At most 10 starts of agents; past that the worker stops the run, and its changes stay visible.
6. **No questions during a run.** When the goal is unclear, the orchestrator stops and says what is missing.
7. **The model** is the one the CLI chooses, for all agents.
8. **One diff and one commit** for the whole run, only when the owner asks (D-018).

Unchanged: no commands and no tests, one run at a time, started by the owner, no schedules.

## Conditions

- The configuration of the CLI is the one that was probed. The probe is repeated through the adapter before the feature is used on real projects.
- The worker stops the run when an agent uses a tool, or an agent is started, that was not allowed. The first message of the CLI does not show the tools of subagents, so checking it is not enough.
- The page of a run shows which agent did what.
- No screen, endpoint or starter profile offers orchestration before it works.

## Options not chosen

- **A chain of runs,** where DevPilot asks a model for the next step and starts a run for it. The owner could approve each step, and it depends less on one CLI. But every step after the first would start on uncommitted changes, against decision 3 of ADR-005, and it needs its own states, limits and recovery. It is close to the workflow engine of Phase 8 and can come with it.
- **All profiles available to every run.** The owner would not know beforehand who can act, and each profile adds to the input.
- **The orchestrator also edits.** Then it could do the work itself instead of giving it to the chosen agents, and "read only" for the others would mean little.

## Consequences

- An orchestrated run uses more of the plan limit than a single one.
- The owner cannot step in between the agents, only cancel.
- The agents cannot check their work by running it. A reviewer agent reads the code; it does not replace the tests.
- "Read only" limits an agent, not the run: its report can lead the orchestrator to let another agent write.
- Agents may work at the same time when the orchestrator starts them together. It is told to start them one after another, but nothing enforces it.
- The feature depends on subagents of Claude Code. Another adapter needs its own way, or does without.
