# DevPilot --- MVP Implementation Plan

**Product:** DevPilot\
**Document:** `MVP_IMPLEMENTATION_PLAN.md`\
**Version:** 1.1 (aligned with `API_CONTRACTS.md` v1.0.1)\
**Date:** 13 December 2026\
**Status:** Proposed implementation baseline\
**Related documents:** `01-PRODUCT_BLUEPRINT.md` (product source),
`04-API_CONTRACTS.md` (authoritative API), `03-BACKEND_ARCHITECTURE.md`

------------------------------------------------------------------------

## 1. Purpose

This document converts the DevPilot Product Blueprint into an actionable
implementation plan for the first usable release.

It defines:

-   the exact MVP boundary;
-   implementation phases and dependencies;
-   epics, tasks, and completion criteria;
-   application architecture and folder conventions;
-   initial database entities;
-   primary routes and user journeys;
-   testing, QA, and release requirements;
-   decisions that must be resolved before implementation.

This is an implementation guide, not a promise that every future module
will be delivered in the MVP.

## 2. MVP outcome

At the end of the MVP, one developer must be able to use DevPilot as a
daily workspace to:

1.  create and maintain personal software projects;
2.  create, organize, prioritize, and complete tasks across projects;
3.  see accurate project and task information on the Overview screen;
4.  configure AI tools, AI models, and reusable agent profiles;
5.  maintain global and project-specific knowledge documents;
6.  find core records quickly;
7.  refresh or reopen the application without losing saved data.

The MVP is successful when these workflows are reliable and
pleasant---not when every navigation item has been implemented.

### 2.1 MVP product boundary

**Included** - Application shell and design system. - Overview. -
Projects (create, edit, archive, restore) and Project Workspace. -
Tasks (create, edit, status change, archive), filtering, sorting, and
list view. - AI Tools registry. - AI Providers registry. - AI Models
registry. - Agent
Profiles and starter templates. - Knowledge Hub with global/project
scope. - Basic global search and command palette, if schedule permits. -
Persistence, validation, error states, tests, and deployment.

**Deferred** - Autonomous AI agent execution. - Workflow execution
engine and visual workflow builder. - Direct control of Cursor,
Windsurf, or Claude Code. - Unsupported IDE session scraping or
telemetry. - GitHub synchronization beyond storing a repository URL. -
Real-time model pricing synchronization. - Advanced analytics and cost
attribution. - Multi-user collaboration and enterprise permissions.

### 2.2 Important product truth

In the MVP, AI Tools, AI Models, and Agent Profiles are configuration
and reference data. They do not imply that DevPilot can launch or
control those tools. Any future live capability must be backed by a real
integration adapter and explicitly exposed as supported.

------------------------------------------------------------------------

## 3. Delivery strategy

> Sequencing is maintained in `ROADMAP.md` (slices S0--S8 mapped to
> milestones M1--M6). This section and §15 are kept for rationale.

Build a thin but complete vertical slice first, then expand it.

Recommended sequence:

1.  Validate product decisions and design foundation.
2.  Build the AppShell and navigation.
3.  Implement Projects persistence and CRUD.
4.  Implement Tasks and project relationships.
5.  Build Project Workspace and Overview from real data.
6.  Add AI configuration modules.
7.  Add Knowledge Hub.
8.  Add search, quality, and release hardening.

Do not build all screens with mock data and postpone the data layer. The
main flows should use persisted records as early as possible.

### Suggested milestones

  -----------------------------------------------------------------------
  Milestone                           Outcome
  ----------------------------------- -----------------------------------
  M0 --- Ready to build               Scope, decisions, design tokens,
                                      architecture agreed

  M1 --- App foundation               AppShell, navigation, shared UI,
                                      data connection

  M2 --- Core workspace               Projects and Tasks work end to end

  M3 --- Daily dashboard              Overview and Project Workspace use
                                      persisted data

  M4 --- AI foundation                Tools, Models, Agent Profiles are
                                      manageable

  M5 --- Knowledge                    Global and project documents are
                                      searchable

  M6 --- MVP release                  QA, accessibility, backup/export
                                      decision, deployment
  -----------------------------------------------------------------------

Time estimates should be added only after the repository, deployment
target, and database choice are confirmed.

------------------------------------------------------------------------

## 4. Decisions and assumptions

Resolve these before creating production infrastructure.

  -----------------------------------------------------------------------
  Decision                            Recommended MVP default
  ----------------------------------- -----------------------------------
  Runtime                             Next.js with Pages Router

  Language                            JavaScript; no TypeScript

  UI styling                          CSS Modules; no styled-components

  App target                          Desktop-first web application

  Design direction                    Linear-inspired, neutral and
                                      compact

  Database                            PostgreSQL; Supabase is a practical
                                      hosted option

  Authentication                      Single-user access appropriate to
                                      deployment; do not expose a public
                                      unprotected instance

  Project ownership                   DevPilot owns project/task metadata

  Repository integration              Store GitHub URL manually in MVP

  Knowledge content                   Markdown stored in PostgreSQL
                                      initially

  AI session tracking                 Defer or allow manual notes only

  AI execution                        Out of scope for MVP

  Testing                             Unit/component tests plus critical
                                      end-to-end journeys
  -----------------------------------------------------------------------

### 4.1 Repository discovery checklist

Before implementation:

-   [ ] Inspect existing repository and current Next.js version.
-   [ ] Confirm Pages Router setup and existing route conventions.
-   [ ] Inspect `package.json` and existing dependencies.
-   [ ] Inspect ESLint and Stylelint configuration.
-   [ ] Confirm whether a database already exists.
-   [ ] Confirm environment variable conventions.
-   [ ] Confirm deployment target and hosting restrictions.
-   [ ] Identify existing UI components that can be reused.
-   [ ] Avoid replacing established project conventions without a
    reason.

------------------------------------------------------------------------

## 5. Application architecture

### 5.1 Logical layers

**Presentation** - Pages and route-level composition. - Feature
components. - Shared UI components. - CSS Modules.

**Application** - Use cases and application services. - Query
orchestration. - Form submission and mutation flows.

**Domain** - Entity definitions. - Status and priority constants. -
Validation and business rules. - Relationship rules.

**Infrastructure** - Database client. - Repositories. - External service
adapters. - Authentication and authorization.

Keep database queries and business rules out of presentational
components. Pages should compose feature components and load or request
data through the application/service layer.

### 5.2 Suggested folder structure

``` text
src/
├── components/
│   ├── ui/
│   │   ├── button/
│   │   ├── badge/
│   │   ├── dialog/
│   │   ├── dropdown-menu/
│   │   ├── input/
│   │   ├── select/
│   │   ├── tabs/
│   │   ├── tooltip/
│   │   └── empty-state/
│   ├── layout/
│   │   ├── app-shell/
│   │   ├── sidebar/
│   │   ├── topbar/
│   │   └── page-header/
│   └── shared/
│       ├── search/
│       ├── project-switcher/
│       └── confirm-dialog/
├── features/
│   ├── overview/
│   ├── projects/
│   ├── tasks/
│   ├── ai-tools/
│   ├── ai-models/
│   ├── ai-agents/
│   └── knowledge/
├── services/
│   ├── projects/
│   ├── tasks/
│   ├── ai-tools/
│   ├── ai-models/
│   ├── ai-agents/
│   └── knowledge/
├── lib/
│   ├── database/
│   ├── auth/
│   ├── validation/
│   └── utils/
├── constants/
├── hooks/
├── styles/
│   ├── tokens.css
│   ├── globals.css
│   └── themes.css
└── pages/
    ├── _app.js
    ├── _document.js
    ├── index.js
    ├── projects/
    │   ├── index.js
    │   ├── new.js
    │   └── [projectId]/
    │       ├── index.js
    │       ├── tasks.js
    │       ├── knowledge.js
    │       └── settings.js
    ├── tasks/
    │   └── index.js
    ├── agents/
    │   └── index.js
    ├── models/
    │   └── index.js
    ├── tools/
    │   └── index.js
    ├── knowledge/
    │   └── index.js
    └── api/
        └── ...
```

This is a suggested starting point. Keep the actual repository structure
consistent with the existing codebase if it already has a sound
convention.

### 5.3 Feature folder convention

Example:

``` text
features/projects/
├── components/
│   ├── project-card/
│   ├── project-list/
│   ├── project-form/
│   └── project-overview/
├── hooks/
├── utils/
├── constants/
└── styles/
```

Use kebab-case for new folder and file names. Keep CSS in CSS Modules.
Use functional React components and hooks.

### 5.4 State and data fetching

-   Persisted server data is the source of truth.
-   Use TanStack Query if client-side caching, invalidation, and
    mutations materially improve the experience.
-   Keep local UI state local: open dialogs, active tabs, temporary
    filters, and selected rows.
-   Avoid duplicating server state in a separate global store without a
    clear need.
-   Avoid `useEffect` for derived values that can be computed during
    render.
-   Invalidate or update relevant queries after mutations.
-   Provide optimistic updates only where rollback behavior is
    well-defined.

------------------------------------------------------------------------

## 6. Initial data model

Use server-generated UUID primary keys (exposed as opaque string IDs,
see ADR-001) and timestamps. Add `created_at` and `updated_at` to
mutable records.

### 6.1 Tables

The authoritative logical data model is `BACKEND_ARCHITECTURE.md` §8. It
is aligned with `API_CONTRACTS.md` §7 and ADR-001. It is not duplicated
here to avoid drift. Summary:

  Table                                 Purpose
  ------------------------------------- ------------------------------------------
  `projects`                            Status `active`/`archived`, `tech_stack`, `instructions`, `archived_at`
  `tasks`                               Nullable `project_id`; statuses `todo`, `in_progress`, `in_review`, `done`, `cancelled`; priorities `low`--`urgent`; `labels`; `archived_at`
  `ai_tools`                            `category` enum, `is_enabled`
  `ai_providers`                        Provider catalog
  `ai_models`                           `provider_id` FK, prices per million + `currency`, `is_preferred`
  `agent_profiles`                      `role`, `instructions`, preferred tool/model, `capabilities`, `is_enabled`
  `agent_profile_projects`              Profile ↔ project references
  `agent_profile_knowledge_documents`   Profile ↔ document references
  `knowledge_documents`                 Nullable `project_id`, `category` enum, `tags`, `archived_at`

Superseded draft values (do not use): project statuses `planning`,
`paused`, `completed`; task status `backlog`; priority `none`; tool
status `active`/`inactive`; `pricing_unit`; `projects.slug`/`icon`/`color`;
`tasks.completed_at`.

### 6.2 Modeling rules

-   A task may be global (`project_id = null`) or belong to one project.
-   A knowledge document is global when `project_id = null`.
-   Do not store API keys in `ai_tools`, `ai_models`, or browser-visible
    records.
-   Do not create Agent Execution or Workflow Run tables until execution
    is actually implemented.
-   Use foreign keys and indexes for relationships and common filters.
-   Use database constraints for required values and valid status values
    where practical.
-   Every business record carries an `owner_id` scope (contract §11/§16
    default). Even in a single-user deployment, define the authorization
    approach before exposing the app publicly.
-   Archive (`archived_at`) instead of hard delete for projects, tasks,
    and knowledge documents; no delete endpoints in v1.
-   Keep timestamps in UTC and format them for the user's locale in the
    UI.

### 6.3 Seed data

Provide optional development seed data: - 3--4 sample projects; - 8--12
tasks across different statuses; - common AI tools; - a few AI providers
and example model records; - Architect, Planner, Developer, Reviewer,
and QA agent profiles; - a small set of global and project knowledge
documents.

Clearly label seed/demo data and never mix it with a real user's
production records.

------------------------------------------------------------------------

## 7. Routes and screen implementation map

  Route                               Screen                 MVP
  ----------------------------------- ---------------------- -------
  `/`                                 Overview               Yes
  `/projects`                         Projects list          Yes
  `/projects/new`                     Create project         Yes
  `/projects/[projectId]`             Project overview       Yes
  `/projects/[projectId]/tasks`       Project tasks          Yes
  `/projects/[projectId]/knowledge`   Project knowledge      Yes
  `/projects/[projectId]/settings`    Project settings       Yes
  `/tasks`                            Global tasks           Yes
  `/tools`                            AI tools registry      Yes
  `/models`                           AI models registry     Yes
  `/agents`                           Agent profiles         Yes
  `/knowledge`                        Global Knowledge Hub   Yes
  `/sessions`                         Sessions               Later
  `/workflows`                        Workflow library       Later
  `/integrations`                     Integrations           Later
  `/analytics`                        Analytics              Later

Use Pages Router conventions. Do not mix App Router APIs such as
`next/navigation` into this implementation.

------------------------------------------------------------------------

## 8. Epic breakdown

Each task below should become an issue in the implementation backlog.
Keep issues small enough to implement and review independently.

# EPIC 0 --- Product and repository readiness

**Goal:** remove ambiguity before coding.

-   [ ] Inspect repository, framework version, scripts, and conventions.
-   [ ] Confirm deployment model and database.
-   [ ] Confirm authentication/security model.
-   [ ] Confirm MVP scope and deferred modules.
-   [ ] Confirm route structure.
-   [ ] Confirm design reference and desktop baseline.
-   [ ] Define environment variable list.
-   [ ] Record architecture decisions in ADRs.

**Acceptance criteria** - Repository conventions are documented. -
Infrastructure choices are confirmed. - MVP scope and non-goals are
agreed. - No unresolved decision blocks the first implementation
milestone.

# EPIC 1 --- Design foundation and AppShell

**Goal:** create a consistent application frame and reusable UI
foundation.

### Tasks

-   [ ] Define semantic color tokens for light theme.
-   [ ] Define semantic color tokens for dark theme.
-   [ ] Define typography scale and font loading.
-   [ ] Define spacing, radius, border, shadow, and focus tokens.
-   [ ] Build global CSS reset and base styles.
-   [ ] Build Button and IconButton.
-   [ ] Build Badge and StatusIndicator.
-   [ ] Build Input, Textarea, and Select.
-   [ ] Build Dialog and ConfirmationDialog.
-   [ ] Build Tabs and DropdownMenu.
-   [ ] Build EmptyState, Skeleton, and Toast.
-   [ ] Build AppShell.
-   [ ] Build collapsible Sidebar.
-   [ ] Build Topbar.
-   [ ] Build PageHeader and Breadcrumbs.
-   [ ] Add theme switcher.
-   [ ] Add active route state and navigation.
-   [ ] Add keyboard focus styling.

**Acceptance criteria** - Every MVP route renders inside the same
shell. - Sidebar collapse/expand works. - Active navigation is
correct. - Light and dark themes are readable. - Shared components have
consistent states and accessible labels. - No feature-specific business
logic is embedded in generic UI components.

# EPIC 2 --- Database and application services

**Goal:** establish reliable persistence before implementing feature
screens.

### Tasks

-   [ ] Configure database project and environments.
-   [ ] Add database client initialization.
-   [ ] Add migration workflow.
-   [ ] Create projects table.
-   [ ] Create tasks table.
-   [ ] Create AI tools/providers/models tables.
-   [ ] Create agent profiles table.
-   [ ] Create knowledge documents table.
-   [ ] Add indexes and foreign keys.
-   [ ] Add server-side validation schemas.
-   [ ] Implement repository/service functions for each entity.
-   [ ] Implement error mapping.
-   [ ] Add seed script.
-   [ ] Add authorization checks to data operations.
-   [ ] Document local setup and migrations.

**Acceptance criteria** - Schema can be created from migrations in a
clean environment. - Core CRUD service operations work. - Invalid
records are rejected server-side. - Database errors do not leak secrets
or raw internal details to the UI. - Seed data can be loaded repeatably
in development.

# EPIC 3 --- Projects

**Goal:** manage personal software projects.

### Tasks

-   [ ] Build Projects page header and actions.
-   [ ] Build project list view.
-   [ ] Build project card/grid view if needed.
-   [ ] Add search by project name/description.
-   [ ] Add status filters.
-   [ ] Add sorting.
-   [ ] Build Create Project form.
-   [ ] Build Edit Project form.
-   [ ] Implement project CRUD service integration.
-   [ ] Add project archive action.
-   [ ] Add restore action.
-   [ ] Build Project Overview page.
-   [ ] Build Project Settings page.
-   [ ] Add tech stack editing.
-   [ ] Add repository URL field and URL validation.
-   [ ] Add project-specific empty states.
-   [ ] Add loading and error states.

**Acceptance criteria** - User can create, edit, archive, and restore a
project. - Project data persists after refresh. - Search, filters, and
sorting behave correctly. - Archived projects are not mixed with active
projects by default. - Project details are reachable from list and
Overview.

# EPIC 4 --- Tasks

**Goal:** provide a lightweight, project-linked task system.

### Tasks

-   [ ] Use task status and priority enums from `packages/contracts`.
-   [ ] Build global Tasks page.
-   [ ] Build task list/table.
-   [ ] Build task create form.
-   [ ] Build task edit form.
-   [ ] Build task detail side panel or route.
-   [ ] Implement create/update/status-change/archive services.
-   [ ] Implement project relationship.
-   [ ] Add status and priority controls.
-   [ ] Add filters for project, status, and priority.
-   [ ] Add sorting and search.
-   [ ] Add due date support.
-   [ ] Add labels.
-   [ ] Add task list within Project Workspace.
-   [ ] Add confirmation for archive actions.
-   [ ] Add empty/loading/error states.

**Acceptance criteria** - User can create global and project-linked
tasks. - Task status and priority persist. - A task appears consistently
in global and project-specific views. - Filters can be combined and
cleared. - Archiving requires confirmation; there is no hard delete in
v1. - Completed tasks are
represented consistently.

**Optional within MVP** - Board view with drag and drop. - Saved
filters. - Bulk status updates.

# EPIC 5 --- Overview

**Goal:** make the home screen an accurate personal command center.

### Tasks

-   [ ] Define Overview data aggregation service.
-   [ ] Build welcome header and quick actions.
-   [ ] Build active project metric.
-   [ ] Build open task metric.
-   [ ] Build recent projects section.
-   [ ] Build My Focus task section.
-   [ ] Build recent projects/tasks lists from `updatedAt` (no activity
    event source in v1).
-   [ ] Add links from metrics to filtered screens.
-   [ ] Add first-use empty state.
-   [ ] Add loading and error states.
-   [ ] Verify Overview on different data volumes.

**Acceptance criteria** - Metrics are calculated from persisted data. -
Clicking a metric opens the relevant filtered view. - Recent projects
are ordered by meaningful activity. - My Focus does not display
unrelated or fabricated data. - Empty account state guides the user to
create the first project/task.

**Note:** do not show active AI sessions, token use, or live agent
status until these are backed by real records or integrations.

# EPIC 6 --- AI Tools and Models

**Goal:** create a structured registry for the user's AI development
ecosystem.

### AI Tools tasks

-   [ ] Build AI Tools page.
-   [ ] Build create/edit tool form.
-   [ ] Add tool categories.
-   [ ] Add website and notes fields.
-   [ ] Add enabled/disabled state (`isEnabled`).
-   [ ] Add search and filtering.

### AI Providers and Models tasks

-   [ ] Build provider registry.
-   [ ] Build model list grouped by provider.
-   [ ] Build create/edit model form.
-   [ ] Add capability tags.
-   [ ] Add optional context window.
-   [ ] Add optional pricing fields with explicit units/currency.
-   [ ] Add preferred model selection.
-   [ ] Add notes. Source/last-verified pricing fields are **not** in the
    v1 contract; record such information in `notes` or propose an
    additive contract change first.

**Acceptance criteria** - Tools, providers, and models can be created
and edited. - Model-provider relationships are valid. - Missing pricing
is displayed as unknown, not zero. - UI does not claim pricing or
availability is live unless synchronized from a supported source.

# EPIC 7 --- Agent Profiles

**Goal:** configure reusable AI roles without implying autonomous
execution.

### Tasks

-   [ ] Define agent role templates.
-   [ ] Build Agent Profiles list.
-   [ ] Build create/edit profile form.
-   [ ] Add instructions editor.
-   [ ] Add preferred tool selection.
-   [ ] Add preferred model selection.
-   [ ] Add capability/skill metadata.
-   [ ] Add enabled/disabled state.
-   [ ] Add duplicate profile action.
-   [ ] Add profile detail view.
-   [ ] Add project/document references where useful.

**Starter profiles** - Architect. - Planner. - Developer. - Code
Reviewer. - QA Engineer. - Researcher.

**Acceptance criteria** - Profiles are reusable configuration records. -
Tool/model references are validated. - User can edit, duplicate, enable,
and disable profiles. - UI clearly distinguishes profile configuration
from a running agent execution.

# EPIC 8 --- Knowledge Hub

**Goal:** store reusable global and project-specific development
context.

### Tasks

-   [ ] Define document categories.
-   [ ] Build global Knowledge Hub list.
-   [ ] Build project Knowledge list.
-   [ ] Build Markdown document editor.
-   [ ] Build document create/edit flow.
-   [ ] Add global/project scope selection.
-   [ ] Add category filter.
-   [ ] Add title/content search.
-   [ ] Add document detail view.
-   [ ] Add updated timestamp.
-   [ ] Add links from project and agent profile pages.
-   [ ] Sanitize Markdown rendering.
-   [ ] Add empty/loading/error states.

**Suggested categories** - Product Requirements. - Technical
Specification. - Architecture. - ADR. - API Documentation. - Coding
Rules. - AI Instructions. - Prompt. - Notes. - Other.

**Acceptance criteria** - Documents can be created, edited, searched,
and archived (no hard delete in v1). - Global documents have no project association. - Project
documents belong to the correct project. - Markdown is rendered
safely. - Document changes persist after refresh.

# EPIC 9 --- Search and productivity UX

**Goal:** reduce navigation friction.

### Tasks

-   [ ] Add global search entry point.
-   [ ] Search projects.
-   [ ] Search tasks.
-   [ ] Search knowledge documents.
-   [ ] Search AI tools, AI models, and agent profiles (supported by the
    `/search` contract; UI may ship them later).
-   [ ] Group results by entity type.
-   [ ] Add keyboard shortcut for command palette.
-   [ ] Add quick-create menu.
-   [ ] Add project switcher.
-   [ ] Add notification/attention entry point if there are real
    notifications.
-   [ ] Add keyboard navigation and focus management.

**Acceptance criteria** - Search results link to the correct detail
page. - Search handles no-results and loading states. - Command palette
can be opened and closed by keyboard. - Shortcuts do not interfere with
typing in form fields. - Do not show non-functional commands.

If time is constrained, deliver global search first and move the full
command palette to a follow-up release.

# EPIC 10 --- Quality, security, and release

**Goal:** make the MVP safe and reliable for daily use.

### Tasks

-   [ ] Unit tests for domain rules and validation.
-   [ ] Component tests for forms and dialogs.
-   [ ] Integration tests for repositories/services.
-   [ ] E2E test: create project.
-   [ ] E2E test: create and update task.
-   [ ] E2E test: project/task relationship.
-   [ ] E2E test: create agent profile.
-   [ ] E2E test: create/search knowledge document.
-   [ ] Verify all core routes on refresh/deep link.
-   [ ] Verify responsive behavior at narrower desktop widths.
-   [ ] Verify keyboard and focus behavior.
-   [ ] Verify error and empty states.
-   [ ] Verify server-side authorization.
-   [ ] Verify secrets are not exposed in client bundles.
-   [ ] Configure production environment variables.
-   [ ] Configure database backups/export.
-   [ ] Add deployment instructions.
-   [ ] Add known limitations document.
-   [ ] Perform release smoke test.

**Acceptance criteria** - Critical E2E journeys pass. - No critical or
high-severity known defects remain. - No credentials are exposed to the
browser. - Core records persist reliably. - A clean deployment can be
completed using the documented steps.

------------------------------------------------------------------------

## 9. Screen-by-screen implementation checklist

### Overview

-   [ ] Page header and quick actions.
-   [ ] Project metric.
-   [ ] Task metric.
-   [ ] Recent projects.
-   [ ] My Focus.
-   [ ] Recent activity.
-   [ ] Empty/loading/error states.

### Projects

-   [ ] List view.
-   [ ] Search/filter/sort.
-   [ ] Create/edit dialog or page.
-   [ ] Archive/restore.
-   [ ] Project overview.
-   [ ] Project settings.

### Project Tasks

-   [ ] Task list scoped to project.
-   [ ] Create task with project preselected.
-   [ ] Edit task.
-   [ ] Status/priority updates.
-   [ ] Empty state.

### Global Tasks

-   [ ] All tasks.
-   [ ] Filters and sorting.
-   [ ] Search.
-   [ ] Task details.
-   [ ] Global task creation.

### AI Tools

-   [ ] Tools list.
-   [ ] Tool create/edit.
-   [ ] Categories.
-   [ ] Status.

### AI Models

-   [ ] Provider list.
-   [ ] Models grouped by provider.
-   [ ] Model create/edit.
-   [ ] Preferred model.
-   [ ] Pricing metadata.

### AI Agents

-   [ ] Profile list.
-   [ ] Role templates.
-   [ ] Profile create/edit.
-   [ ] Tool/model preferences.
-   [ ] Enable/disable.

### Knowledge

-   [ ] Global documents.
-   [ ] Project documents.
-   [ ] Markdown editor.
-   [ ] Categories.
-   [ ] Search.
-   [ ] Safe rendering.

------------------------------------------------------------------------

## 10. Definition of ready and definition of done

### Definition of Ready

A backlog item is ready when: - its user value is clear; - the affected
screen/flow is identified; - acceptance criteria are written; - data
requirements are understood; - dependencies are known; - edge cases and
error states are considered; - design is available or the UI pattern is
already established.

### Definition of Done

A backlog item is done when: - implementation follows the established
architecture; - JavaScript and CSS Modules conventions are followed; -
ESLint and Stylelint pass; - validation is implemented on the server for
persisted data; - loading, empty, success, and error states are handled
as relevant; - keyboard and focus behavior are usable; - tests cover
important behavior; - no unrelated project configuration has been
changed; - documentation is updated when needed.

------------------------------------------------------------------------

## 11. QA test plan

### Core functional journeys

**A. Project lifecycle** 1. Create a project with name, description, and
tech stack. 2. Open project details. 3. Edit description and tech stack.
4. Archive project. 5. Restore project. 6. Verify persistence after
refresh.

**B. Task lifecycle** 1. Create a task inside a project. 2. Create a
global task. 3. Change status and priority. 4. Filter by project and
status. 5. Open task detail. 6. Complete task. 7. Verify consistency in
global and project views.

**C. Agent profile** 1. Create a Developer profile. 2. Add instructions.
3. Select a registered tool and model. 4. Save. 5. Duplicate profile. 6.
Disable one profile. 7. Verify no execution is implied.

**D. Knowledge** 1. Create a global coding rules document. 2. Create a
project-specific architecture document. 3. Edit both. 4. Search by title
and content. 5. Verify scope and project association. 6. Verify Markdown
safety.

**E. Overview** 1. Open with no data. 2. Create project and tasks. 3.
Verify metrics update. 4. Navigate from metrics to relevant lists. 5.
Verify recent project ordering. 6. Verify empty states disappear
appropriately.

### Edge cases

-   empty and whitespace-only titles;
-   very long project/task names;
-   duplicate submissions;
-   invalid repository URLs;
-   archiving a project with tasks/documents (no cascade);
-   archived project behavior;
-   unknown model pricing;
-   agent profile referencing a tool/model/project/document that is no
    longer valid (tools/models cannot be deleted in v1);
-   database/network failure;
-   stale data in multiple tabs;
-   direct navigation to a missing project ID;
-   Markdown containing unsafe HTML;
-   keyboard shortcuts while editing text.

### Suggested project deletion policy

Prefer archive over hard delete. If hard deletion is later supported,
require confirmation and define whether tasks/documents are deleted,
detached, or blocked. Never cascade-delete user content without an
explicit product decision.

------------------------------------------------------------------------

## 12. Release checklist

Checked on 22 December 2026 (issue #59) on the local installation
(ADR-003), at commit `fdc5547`.

### Before release

-   [x] MVP scope is frozen. Contract v1.0.9; anything new starts with a
    contract change and an ADR (`ROADMAP.md`).
-   [x] All required migrations are applied. `pnpm local:install`: 6 of 6.
-   [x] Production environment variables are configured. `.env.production`,
    checked at every start.
-   [x] Authentication/access control is verified. No sign-in by decision
    (ADR-003): listens on `127.0.0.1` only and refuses a foreign `Host` or
    `Origin` with `403`.
-   [x] Seed/demo data is not present in production unless intentionally
    enabled.
-   [x] Core E2E tests pass. In CI on every pull request.
-   [x] Lint checks pass. In CI on every pull request.
-   [x] Backup/export path is documented. `05-LOCAL_INSTALLATION.md`.
-   [x] Error states and empty states are reviewed. QA pass, issue #58.
-   [x] No fake AI status, model availability, or usage metrics are
    displayed.

### Release smoke test

Run with a script in Chromium on the installed build and settings, with a
temporary database, because records cannot be deleted from the real one.
The real installation was then started and answered.

-   [x] Sign in/access application.
-   [x] Open Overview.
-   [x] Create project.
-   [x] Create project task.
-   [x] Update task status.
-   [x] Create agent profile.
-   [x] Create knowledge document.
-   [x] Refresh browser.
-   [x] Confirm data remains.
-   [x] Confirm navigation and deep links work.

### After release

-   [ ] Capture user feedback and friction points.
-   [ ] Review defects and performance.
-   [ ] Prioritize improvements from observed usage.
-   [ ] Do not add orchestration until the core workspace is stable.

------------------------------------------------------------------------

## 13. Post-MVP roadmap

> The order is set in `ROADMAP.md` §7. By D-015 (ADR-004) the execution
> foundation (worker, agent adapter, execution logs and status,
> cancellation), listed below under release 2.0, comes before release 1.1.

### Release 1.1 --- Workflow templates and session records

-   Manual AI session records.
-   Workflow template library.
-   Link tasks to sessions and workflow templates.
-   Execution notes and outcomes.

### Release 1.2 --- GitHub read integration

-   Connect GitHub using least-privilege permissions.
-   List repositories.
-   Link repository to project.
-   Display recent commits and pull requests where supported.
-   Show sync status and errors.

### Release 1.3 --- Usage and analytics foundation

-   Import provider usage where APIs support it.
-   Normalize provider/model usage records.
-   Track source and confidence.
-   Cost by provider/model/project where attribution is reliable.

### Release 2.0 --- Workflow execution

-   Workflow schema and builder.
-   Background execution worker.
-   Agent/tool adapters.
-   Execution logs and status.
-   Retry, cancellation, and resume.
-   Human approval gates.

### Release 2.1 --- Daily intelligence

-   Daily briefing.
-   Stale task/project detection.
-   Workflow recommendations.
-   Model selection suggestions based on configured preferences and
    measured outcomes.

------------------------------------------------------------------------

## 14. Risks and implementation guardrails

1.  **Do not overbuild the workflow engine early.** The workspace must
    first solve project/task/context fragmentation.
2.  **Do not fake integrations.** A manual record is better than a
    misleading "Connected" status.
3.  **Do not conflate profiles and executions.** Configuration and
    runtime state have different lifecycles.
4.  **Do not make Overview a vanity dashboard.** Every metric must
    answer a real question and link to useful detail.
5.  **Do not build a generic design system for months.** Implement only
    the components required by the first screens, then extract reusable
    patterns.
6.  **Do not store secrets in ordinary entity tables.** Use secure
    server-side secret storage.
7.  **Do not make destructive operations implicit.** Archive by default
    and confirm permanent deletion.
8.  **Do not let mock data leak into production.** Use explicit
    development seed paths.
9.  **Do not add multi-user complexity without a need.** But establish
    ownership and authorization boundaries before public deployment.
10. **Do not tie the product to one AI vendor.** Use provider/tool
    adapters and capability declarations.

------------------------------------------------------------------------

## 15. First implementation sprint

The first sprint should produce a navigable shell and a working project
vertical slice---not just static mockups.

### Sprint goal

A user can open DevPilot, navigate the shell, create a project, see it
in the Projects list, and open its detail page.

### Sprint backlog

1.  Inspect repository and confirm architecture decisions.
2.  Set up design tokens and global styles.
3.  Build AppShell, Sidebar, and Topbar.
4.  Configure database connection and migration workflow.
5.  Create `projects` table and repository/service.
6.  Build Projects list page.
7.  Build Create Project form.
8.  Build Project Overview route.
9.  Add loading, empty, validation, and error states.
10. Add tests for project creation and retrieval.
11. Verify deep links and refresh behavior.

### Sprint acceptance criteria

-   App shell is navigable.
-   Projects can be created and persisted.
-   Project list reflects database records.
-   Project detail route works on direct load.
-   Invalid project data is rejected.
-   Core project journey passes tests.

------------------------------------------------------------------------

## 16. Final implementation recommendation

Build DevPilot in this order:

**AppShell → Projects → Tasks → Project Workspace → Overview → AI
Tools/Models → Agent Profiles → Knowledge Hub → Search → QA/Release.**

This order creates a useful product early, validates the central data
model, and delays the most integration-dependent work until there is a
stable workspace to connect it to.

The MVP should be judged by one question:

**Does DevPilot make it easier to understand, organize, and continue
personal AI-assisted development across multiple projects and tools?**

If the answer is yes, the product has a strong foundation for sessions,
integrations, workflows, orchestration, and analytics.
