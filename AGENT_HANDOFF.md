# Instructions for the Next AI Agent

You are continuing the DevPilot project from a planning handoff package.

## Mandatory context

- Begin with `README.md`, `PROJECT_CONTEXT.md` and `DECISIONS_AND_OPEN_QUESTIONS.md`.
- `docs/04-API_CONTRACTS.md` is the authoritative API specification. The user explicitly confirmed this.
- Preserve the MVP boundary. Do not implement workflows or provider inference as if they are available features. Three exceptions after the MVP: agent executions, limited to ADR-005 and ADR-008 (files only, local installation; one agent of a run may start others that the owner added, so far through the API only), GitHub data on the project page, limited to ADR-006 (read-only, on request), and the import of a task from Jira, limited to ADR-007 (one issue, read-only, on request).
- Implementation is authorized as of 13 December 2026 and follows `ROADMAP.md` slice by slice. Work is tracked in GitHub issues (one per slice layer, epics #60–#68) and in the GitHub Project “DevPilot MVP”. One branch and one PR per issue, with `Closes #N`.
- The package contains source documents as snapshots. Reconcile known drift before coding.

## Do not assume

- Do not assume the included early contracts package matches the latest API contract.
- Do not assume package manager, Node version, ESM/CJS, workspace tooling or dependency versions.
- Do not assume authentication, hosting or deployment choices are final.
- Do not convert proposed defaults into confirmed decisions without review.

## First task when implementation is authorized (done: Phase 0, 13 December 2026)

Inspect the target repository and manifests. Then create a specification-alignment change:
1. update backend architecture to match the API contract;
2. update MVP plan only where it conflicts;
3. record unresolved decisions;
4. present a concise change summary for approval if changes materially affect scope.

Only then implement the contracts package and test it.
