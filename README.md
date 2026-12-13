# DevPilot — Project Handoff Package

**Purpose:** единый handoff-пакет для продолжения разработки DevPilot в других AI-агентах.  
**Snapshot date:** 13 December 2026  
**Current phase:** Phase 0 (specification alignment) completed on 13 December 2026. Code implementation has not been approved or started.

## Start here

0. Read `ROADMAP.md` — **the single plan**: vertical slices S0–S8, decision gates, Definition of Done.
1. Read `PROJECT_CONTEXT.md` — что такое DevPilot, для кого он создаётся и какую проблему решает.
2. Read `DECISIONS_AND_OPEN_QUESTIONS.md` — принятые решения, рабочие допущения и вопросы без ответа.
3. Read `IMPLEMENTATION_ORDER.md` — рекомендуемая последовательность дальнейшей работы.
4. Read `docs/01-PRODUCT_BLUEPRINT.md` — исходный продуктовый документ.
5. Read `docs/02-MVP_IMPLEMENTATION_PLAN.md` — объём MVP и план поставки.
6. Read `docs/03-BACKEND_ARCHITECTURE.md` — backend architecture baseline.
7. Read `docs/04-API_CONTRACTS.md` — **главный источник истины для HTTP API и DTO**.
8. Read `docs/adr/` — architecture decision records (ADR-001: identifiers).

## Source-of-truth hierarchy

После явного решения пользователя от 13 December 2026:

- `docs/04-API_CONTRACTS.md` is the authoritative API contract.
- `packages/contracts` is intended to become the machine-readable implementation of that contract.
- Backend architecture, frontend implementation, database mappings and OpenAPI must conform to the API contract.
- Product scope and MVP priorities are described by the Product Blueprint and MVP Implementation Plan.
- If documents disagree, do not silently choose a conflicting definition: follow the API contract for API-level details and record/update the conflicting document.

## Status

Phase 0 reconciled the architecture (v1.1) and the MVP plan (v1.1) with the API contract (v1.0.1). The Product Blueprint carries a reconciliation note. The change log and the remaining open items are in `DECISIONS_AND_OPEN_QUESTIONS.md` §6, §6a and §8. The unmodified originals remain in `DEVPILOT_HANDOFF_PACKAGE.zip`.

The early `docs/archive/contracts-package-early-draft.zip` is **superseded**: rewrite `packages/contracts` from the contract instead of patching it.

No backend or frontend implementation was performed as part of this handoff. This package organizes existing work and captures the decisions/reasoning needed by the next agent.
