# DevPilot — Project Context

## 1. Product summary

DevPilot is a desktop-first **Personal AI Development Workspace**: a control plane around AI-assisted software development. It is not intended to replace an IDE or coding agent such as Cursor or Windsurf. It provides one place to organize projects, development tasks, reusable AI configurations, project knowledge and, in later phases, agent/workflow execution.

**Positioning:** Your Personal AI Development Workspace.

## 2. Problem being addressed

AI-assisted development spreads work across IDEs, coding assistants, agent platforms, repositories, notes and task trackers. The developer can lose visibility into:
- what projects are active and what matters next;
- which tasks are in progress and their status;
- which AI tools/models are used;
- what reusable agent instructions exist;
- where project decisions, specifications and prompts are stored;
- eventually, what automated runs happened and what outcomes they produced.

DevPilot aims to provide a coherent project-centric overview without requiring the user to abandon existing development tools.

## 3. Product principles

- **Project-centric:** projects are the main organizing context.
- **Useful without orchestration:** the MVP must deliver value before real agent execution exists.
- **Human in control:** automation should be observable and require approval at appropriate points.
- **Incremental delivery:** do not expose future capabilities as if they already work.
- **Structured context:** project knowledge and reusable agent instructions should be stored in a predictable way.
- **IDE-agnostic:** integrations augment the workspace rather than replacing development tools.

## 4. Product areas

The broader product vision includes:
- Overview / dashboard
- Projects
- Tasks
- AI Tools
- AI Providers
- AI Models
- Agent Profiles
- Knowledge Hub
- Integrations
- Sessions
- Workflows
- Analytics

The MVP deliberately narrows this list. Sessions, workflow execution, agent runtime, IDE control/telemetry, live provider calls and broad integrations are future capabilities.

## 5. MVP outcome

A single developer should be able to:
1. create and maintain projects;
2. create, organize, prioritize and complete tasks across projects;
3. see accurate project/task information on Overview;
4. maintain a registry of AI tools and AI models;
5. configure reusable agent profiles (configuration only);
6. maintain global and project-scoped knowledge documents;
7. search core records;
8. reload/reopen the app without losing persisted data.

MVP value is reliability and clarity, not the number of menu items.

## 6. Technical direction captured in the planning documents

- Frontend: Next.js, Pages Router, React, JavaScript.
- Styling: CSS Modules.
- Backend: separate Node.js API using Fastify.
- Persistence: PostgreSQL; Prisma is the proposed ORM.
- API: REST under `/api/v1`.
- Contracts: shared JavaScript schemas with Zod are the proposed runtime validation mechanism.
- Testing: Vitest is proposed for contract/package tests.
- Architecture: modular monolith for the MVP.
- Worker/queue: deferred until there are actual background jobs; Redis/BullMQ are not MVP prerequisites.

These are planning baselines, not proof that repository configuration or dependency versions have already been established.

## 7. Explicit MVP non-goals

Do not implement or simulate:
- AI provider inference calls;
- real agent execution;
- workflow engine;
- execution sessions;
- IDE control or telemetry;
- GitHub synchronization;
- live model/pricing synchronization;
- Worker, Redis or BullMQ;
- SSE/WebSockets;
- multi-user collaboration or enterprise permissions.

Agent executions were added after the MVP, limited to ADR-005 (files only, local installation); see D-015 to D-017. One agent of a run can start others that the owner added, so far through the API only (ADR-008, D-026). A read-only GitHub panel on the project page was added too, limited to ADR-006 (D-021), and then the import of a task from a Jira issue, limited to ADR-007 (D-023).

An enabled Agent Profile is a saved configuration, not a running agent. AI Tools, Providers and Models are catalog/reference data in the MVP.
