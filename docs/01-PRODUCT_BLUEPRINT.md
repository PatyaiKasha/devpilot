# DevPilot --- Project Plan & MVP Blueprint

**Product:** DevPilot\
**Working title:** Personal AI Development Workspace\
**Document type:** Product and delivery plan\
**Version:** 1.0\
**Date:** 13 December 2026

> **Reconciliation note (Phase 0, 13 December 2026).** This document is
> the product vision and is kept as written. Where it disagrees with
> `04-API_CONTRACTS.md` on MVP behavior, the contract wins:
>
> -   Task statuses are `todo`, `in_progress`, `in_review`, `done`,
>     `cancelled`. There is no *Backlog*. Priorities are `low`, `medium`,
>     `high`, `urgent`. There is no *None*.
> -   Projects, tasks, and knowledge documents are **archived**, not
>     deleted. There are no hard-delete endpoints in v1.
> -   Task *duplicate*, *task activity history*, and *My Tasks* (assignee)
>     are not in the v1 contract. They need a contract change before
>     implementation.
>
> See `DECISIONS_AND_OPEN_QUESTIONS.md` §4.

------------------------------------------------------------------------

## 1. Executive summary

DevPilot is a desktop-first personal workspace for managing AI-first
software development. It brings projects, tasks, AI tools, agent
profiles, sessions, workflows, project knowledge, integrations, and
development analytics into one coherent interface.

DevPilot is **not intended to replace an IDE** such as Cursor, Windsurf,
or an agentic coding tool. Its role is to provide a control plane around
those tools:

-   maintain a clear picture of active projects and priorities;
-   organize development work and project context;
-   define reusable AI agent profiles and workflow templates;
-   track external AI sessions and execution outcomes where integrations
    permit;
-   connect source-control and AI-provider data;
-   gradually automate repeatable development workflows while keeping
    the human in control.

The product should be delivered incrementally. The first release must be
useful even without live AI-agent orchestration: a reliable project/task
workspace with a clean Linear-inspired interface, local project context,
and a structured registry for AI tools and agents.

### Product positioning

**Your Personal AI Development Workspace.**

One place to organize projects, coordinate AI-assisted work, and
understand what is happening across your development ecosystem.

### Product principles

1.  **Project-centric:** projects are the primary organizing context.
2.  **AI-native, not AI-dependent:** the core workspace remains useful
    before deep AI integrations exist.
3.  **Human-in-control:** approvals and explicit permissions for
    consequential actions.
4.  **Observable:** distinguish real integration data from manually
    entered or estimated data.
5.  **Composable:** tools, agents, models, workflows, and sessions are
    separate concepts.
6.  **Progressive automation:** start with tracking and reusable
    templates; add execution and orchestration later.
7.  **Low cognitive load:** compact navigation, clear hierarchy,
    keyboard-first interactions, restrained visuals.

------------------------------------------------------------------------

## 2. Product goals and non-goals

### 2.1 Goals

-   Provide one overview of personal development activity.
-   Manage multiple side projects and their technical context.
-   Maintain a lightweight task system linked to projects.
-   Store AI tools, model preferences, and reusable agent profiles.
-   Keep project instructions and documentation accessible to AI
    workflows.
-   Track AI sessions and agent executions as distinct records.
-   Introduce repeatable workflows for common engineering activities.
-   Integrate with GitHub and selected AI providers over time.
-   Make AI usage, cost, and workflow outcomes measurable when reliable
    data is available.

### 2.2 Non-goals

The initial product is not intended to:

-   replace Cursor, Windsurf, VS Code, or another IDE;
-   replace Jira, Linear, or GitHub Issues for large teams;
-   build or host foundation models;
-   guarantee direct control of every third-party coding tool;
-   scrape private IDE session data through unsupported mechanisms;
-   automatically deploy production code without explicit authorization;
-   provide a general-purpose no-code automation platform;
-   become a full enterprise multi-tenant project management system.

### 2.3 Target user and primary use cases

**Primary user:** an individual developer working on several personal or
experimental software projects and using multiple AI coding tools.

Core use cases:

1.  Review all active projects and decide what to work on.
2.  Open a project and understand its status, stack, repository, tasks,
    and instructions.
3.  Capture and prioritize tasks without switching to a separate project
    tracker.
4.  Define reusable agent roles such as Architect, Planner, Developer,
    Reviewer, and QA Engineer.
5.  Record which AI tool/model was used for a task.
6.  Keep project documentation and coding rules organized.
7.  Review recent activity, completed work, and pending decisions.
8.  Later, launch repeatable workflows and inspect their executions.

------------------------------------------------------------------------

## 3. Product scope and module map

The product is organized into ten modules. Their delivery priority is
intentionally different.

  -----------------------------------------------------------------------
  Module                  Purpose                 Initial priority
  ----------------------- ----------------------- -----------------------
  Overview                Personal command center MVP
                          and daily focus         

  Projects                Project registry and    MVP
                          project workspace       

  Tasks                   Personal backlog and    MVP
                          task execution tracking 

  AI Agents               Reusable agent profiles MVP foundation
                          and role definitions    

  Sessions                Record AI tool sessions Later
                          and their outcomes      

  Workflows               Reusable multi-step     Later
                          development processes   

  AI Models               Provider/model registry MVP foundation
                          and model profiles      

  Knowledge Hub           Global and              MVP
                          project-specific        
                          context                 

  Integrations            External connections    Later
                          and permissions         

  Analytics               Usage, cost, and        Later
                          productivity insights   
  -----------------------------------------------------------------------

### Global application capabilities

These capabilities are shared across modules:

-   global search;
-   command palette (`Cmd/Ctrl + K`);
-   project switcher;
-   quick-create actions;
-   notifications and approval inbox;
-   activity feed;
-   keyboard navigation;
-   light/dark theme;
-   responsive behavior for narrower windows, while prioritizing
    desktop.

------------------------------------------------------------------------

## 4. Information architecture and navigation

### Primary sidebar

**Workspace** - Overview - Projects - Tasks

**AI Development** - AI Agents - Sessions - Workflows - AI Models

**Resources** - Knowledge Hub - Integrations - Analytics

**Application** - Settings

The sidebar should be collapsible. Keep the primary navigation stable
and avoid adding every subpage as a top-level item.

### Global top bar

-   current section / breadcrumbs;
-   global search;
-   command palette entry point;
-   create button;
-   notifications;
-   profile/settings menu.

### Contextual navigation

Project pages use their own tabs:

-   Overview
-   Tasks
-   Agents
-   Sessions
-   Workflows
-   Git
-   Knowledge
-   Settings

Only show tabs that are useful in the current release. Future modules
can appear progressively rather than as empty destinations.

------------------------------------------------------------------------

## 5. UX and visual direction

### 5.1 Design direction

**Linear-inspired, desktop-first, hybrid project + AI workspace.**

The interface should feel like a focused developer tool rather than a
futuristic control room.

Characteristics:

-   neutral surfaces and restrained accent color;
-   compact typography and dense but readable information;
-   clear page titles and action hierarchy;
-   consistent tables, lists, cards, badges, and side panels;
-   minimal gradients and decorative effects;
-   keyboard-first navigation;
-   contextual right-side inspector for selected tasks or records;
-   meaningful empty, loading, error, and disconnected states.

### 5.2 Layout baseline

Design primarily for a 1440 × 900 desktop viewport.

  Element                Starting specification
  ---------------------- ---------------------------------
  Sidebar                224--240 px, collapsible
  Top bar                56--64 px
  Main content padding   24--32 px
  Context inspector      320--360 px
  Card radius            8--12 px
  Main content           Flexible grid, up to 12 columns

These are design starting points, not immutable constraints. Validate
them in the prototype.

### 5.3 Design system

Define tokens for:

-   color roles: background, surface, elevated surface, border, primary
    text, secondary text, accent, success, warning, danger;
-   typography: font family, sizes, weights, line heights;
-   spacing scale;
-   radii;
-   shadows;
-   focus rings;
-   transitions;
-   z-index layers.

Initial font direction: Inter or a comparable neutral UI sans-serif.

Support light and dark themes. Build semantic tokens rather than
hardcoding colors in feature styles.

### 5.4 Core reusable components

-   AppShell
-   Sidebar
-   Topbar
-   Breadcrumbs
-   CommandPalette
-   GlobalSearch
-   ProjectSwitcher
-   PageHeader
-   Button / IconButton
-   Badge / StatusIndicator
-   Card
-   DataTable
-   FilterBar
-   Tabs
-   DropdownMenu
-   Dialog / ConfirmationDialog
-   Drawer / ContextInspector
-   FormField
-   EmptyState
-   Skeleton
-   Toast
-   ActivityItem
-   ProjectCard
-   TaskRow
-   AgentCard
-   ThemeSwitcher

------------------------------------------------------------------------

## 6. Screen specifications

### 6.1 Overview

**Purpose:** show what is happening and what deserves attention.

Recommended sections:

1.  Welcome header, date, and quick actions.
2.  Summary metrics:
    -   active projects;
    -   open tasks;
    -   active or recently updated AI sessions (only when tracked);
    -   pending approvals or attention items.
3.  Continue working: recently active projects.
4.  My Focus: a small prioritized list of tasks.
5.  Recent activity: project, task, integration, and workflow events.
6.  AI activity: agent/session statuses when available.

MVP behavior: - all displayed data comes from the application's own
database; - no fabricated live status or token metrics; - empty states
guide the user to create a project or task; - metrics link to their
corresponding filtered views.

### 6.2 Projects list

Capabilities: - create, edit, archive, and restore projects; - search by
name and description; - filter by status and technology; - switch
between list and grid views; - sort by updated date, name, or status.

Project card/row fields: - name; - short description; - status; -
technology tags; - repository URL, if configured; - open task count; -
last updated time.

Project creation fields: - name (required); - description; - status; -
technologies; - repository URL; - local project path (optional metadata
only in the first release); - project color/icon (optional).

### 6.3 Project workspace

Overview: - project description; - status and tech stack; - repository
link; - current focus / milestone (optional); - recent tasks; - recent
activity; - project instructions summary.

Tabs: - Overview; - Tasks; - Agents; - Sessions; - Workflows; - Git; -
Knowledge; - Settings.

MVP: implement Overview, Tasks, Knowledge, and Settings. Other tabs can
be hidden or shown as clearly marked future capabilities.

### 6.4 Tasks

Core views: - All Tasks; - My Tasks; - By Project; - Board; - List.

Suggested statuses: - Backlog; - Todo; - In Progress; - In Review; -
Done; - Cancelled.

Suggested priorities: - Urgent; - High; - Medium; - Low; - None.

Task fields: - title (required); - description; - project (optional
globally, required when created inside a project); - status; -
priority; - labels; - due date (optional); - assignee type and reference
(human or agent profile, later); - linked workflow (later); - external
issue/PR references (later).

MVP interactions: - create, edit, delete with confirmation, and
duplicate; - change status and priority inline; - filter and sort; -
search; - open task detail in a side panel or dedicated route; - link
task to a project; - show task activity history.

AI execution must not be presented as functional until an actual
execution adapter exists. In the MVP, tasks may store an intended
agent/profile as planning metadata, but should not claim to have
launched it.

### 6.5 AI Agents

Separate **Agent Profile** from **Agent Execution**.

Agent Profile fields: - name; - role; - description; - system
instructions; - preferred tool; - preferred model/profile; -
skills/references; - allowed capabilities; - approval policy; -
enabled/disabled state.

Initial reusable roles: - Architect; - Planner; - Developer; - Code
Reviewer; - QA Engineer; - Researcher.

MVP: create, edit, view, enable/disable, and duplicate agent profiles.
Treat them as reusable configurations, not autonomous processes.

### 6.6 AI Models

MVP foundation: - provider registry; - model name; -
capabilities/tags; - context window (optional); - pricing fields
(optional, manually maintained); - preferred/default flag; - notes.

Do not imply live availability or up-to-date pricing without a provider
data source. Keep provider credentials out of client-side code.

### 6.7 Knowledge Hub

Two levels:

**Global knowledge** - personal coding rules; - global AI
instructions; - reusable prompts; - general development notes; -
reusable skills references.

**Project knowledge** - product requirements; - technical
specifications; - architecture notes; - ADRs; - API documentation; -
project-specific instructions; - development notes.

MVP capabilities: - create, edit, delete, and search documents; -
associate documents with a project or keep them global; - categorize
documents; - use a Markdown editor or a simple structured editor; -
display document metadata and last updated time.

Future: context assembly that selects relevant knowledge for a task or
agent execution.

### 6.8 Sessions

A Session is a record of a work conversation/run in an external AI tool.
It is not the same as an Agent Profile.

Future fields: - title; - tool/provider; - project; - linked task; -
model (if known); - external session URL/identifier (if supported); -
start/end time; - status; - summary; - related commits/PRs; - usage/cost
data (if available).

MVP: session tracking is optional and may be deferred. If included,
support manual session records rather than unsupported IDE scraping.

### 6.9 Workflows

A Workflow is a reusable template. A Workflow Run is one execution of
that template.

Example template: Feature Development: 1. Clarify requirements. 2.
Create implementation plan. 3. Human approval. 4. Implement. 5. Review.
6. Run tests. 7. Summarize results.

Future workflow builder: - trigger; - ordered steps; -
conditions/branches; - assigned agent profile; - input/output schema; -
approval gates; - retry policy; - execution history.

MVP: store workflow ideas as templates or documentation only if needed.
Do not build a visual workflow engine in the first release.

### 6.10 Integrations

Future integration categories: - source control: GitHub; - AI coding
tools: Cursor, Windsurf, Claude Code; - AI providers: OpenAI, Anthropic,
Google; - deployment: Vercel; - project management: Jira.

For each integration, show: - connection status; - granted
permissions; - available capabilities; - last successful sync; - error
state; - disconnect/reconnect action.

Only advertise capabilities that are supported by the actual API or
local adapter. Never assume that a tool exposes session control or
telemetry.

### 6.11 Analytics

Future metrics: - AI usage by provider/model/project; - cost by project
and task; - workflow success rate; - average execution duration; - human
intervention rate; - rework rate; - task completion trends.

Define data provenance for every metric: - directly reported by
provider; - imported from integration; - manually entered; - estimated.

Do not calculate productivity from lines of code or token volume alone.

------------------------------------------------------------------------

## 7. MVP definition

### 7.1 MVP objective

Deliver a useful personal development workspace that allows the user to:

1.  create and organize projects;
2.  track tasks across projects;
3.  see an accurate overview of current work;
4.  maintain reusable AI agent profiles and model/tool preferences;
5.  store global and project-specific knowledge;
6.  navigate the application quickly with search and keyboard shortcuts.

The MVP should establish the data model and UI foundation needed for
later integrations and orchestration without prematurely implementing
complex automation.

### 7.2 MVP scope --- Must have

**Application foundation** - desktop AppShell; - sidebar and topbar; -
routing; - theme tokens and light/dark mode; - reusable component
library; - global error, loading, and empty states.

**Overview** - project summary; - task summary; - recent projects; -
focus tasks; - recent application activity.

**Projects** - project list; - project creation/editing; - project
details; - project status and tech stack; - archive/restore.

**Tasks** - global task list; - project task list; - task
create/edit/delete; - status and priority; - filters, sorting, search; -
task detail panel.

**AI foundation** - AI tool registry (manual configuration); - AI model
registry (manual configuration); - Agent Profile CRUD; - initial agent
role templates.

**Knowledge** - global documents; - project documents; - Markdown
content; - search and categories.

**Quality** - form validation; - responsive desktop behavior; -
accessibility basics; - automated tests for critical flows; - seed/demo
data for development.

### 7.3 Should have

-   board view for tasks;
-   command palette;
-   global search across projects/tasks/documents;
-   project switcher;
-   quick-create menu;
-   activity feed;
-   keyboard shortcuts;
-   import/export of personal workspace data.

### 7.4 Could have

-   manually registered AI sessions;
-   GitHub repository link and basic metadata;
-   workflow template library without execution;
-   customizable Overview widgets;
-   labels management;
-   saved filters.

### 7.5 Explicitly out of MVP

-   autonomous agent execution;
-   multi-agent orchestration;
-   visual workflow builder and execution engine;
-   direct Cursor/Windsurf session control;
-   unsupported IDE telemetry collection;
-   automatic Git operations;
-   automatic deployment;
-   real-time model price synchronization;
-   advanced cost analytics;
-   multi-user collaboration and role management.

### 7.6 MVP acceptance criteria

The MVP is considered complete when:

-   a user can create, edit, archive, and reopen a project;
-   a user can create, update, filter, and complete tasks;
-   tasks can be linked to projects and viewed globally or within a
    project;
-   Overview reflects persisted project and task data accurately;
-   a user can create and edit agent profiles;
-   a user can register AI tools and model preferences;
-   a user can create, edit, search, and associate knowledge documents;
-   application state survives refresh and a new session;
-   loading, empty, validation, and error states are implemented;
-   no screen displays fabricated integration status, usage, or cost;
-   critical user journeys have automated tests;
-   the app can be deployed and used with a documented setup process.

------------------------------------------------------------------------

## 8. MVP user journeys

### Journey A --- Set up a new project

1.  Open Projects.
2.  Select New Project.
3.  Enter name and description.
4.  Add tech stack.
5.  Optionally add repository URL.
6.  Add project instructions or documents.
7.  Save.
8.  Land on the new Project Overview.

Success: the project is available in the global list and Overview.

### Journey B --- Plan and track work

1.  Open a project.
2.  Create a task.
3.  Add description and priority.
4.  Set status to Todo.
5.  Move it to In Progress when work begins.
6.  Update status to In Review or Done.
7.  Review it in global Tasks and project Tasks.

Success: one task record remains consistent across all views.

### Journey C --- Configure an AI role

1.  Open AI Agents.
2.  Create an agent profile.
3.  Select a role template.
4.  Edit instructions.
5.  Set preferred tool and model.
6.  Add relevant knowledge references.
7.  Save and enable the profile.

Success: the profile is reusable configuration, clearly distinguished
from an active execution.

### Journey D --- Maintain project knowledge

1.  Open Knowledge Hub or Project Knowledge.
2.  Create a document.
3.  Choose global or project scope.
4.  Add category and Markdown content.
5.  Save.
6.  Search and reopen the document.

Success: knowledge is discoverable and associated with the right
context.

------------------------------------------------------------------------

## 9. Delivery roadmap

The roadmap is organized by outcomes rather than fixed calendar dates.
Actual duration depends on implementation capacity and integration
complexity.

### Phase 0 --- Discovery and product definition

Deliverables: - confirmed product scope; - user journeys; - sitemap; -
domain glossary; - MVP acceptance criteria; - initial data model; -
technical risk list.

Exit criteria: - MVP boundaries are agreed; - every MVP screen has a
defined purpose; - core entities and relationships are understood.

### Phase 1 --- UX/UI foundation

Deliverables: - design tokens; - typography and spacing system; -
component inventory; - AppShell; - sidebar and topbar; - responsive
desktop layout; - navigation prototype; - Overview and Projects mockups.

Exit criteria: - primary navigation is validated; - key screens use
consistent components; - empty/loading/error states are designed.

### Phase 2 --- Application foundation

Deliverables: - Next.js application structure; - routing; - database
schema and migrations; - data access/service layer; - validation; -
error handling; - seed data; - authentication decision and
implementation if required.

Exit criteria: - application can persist and retrieve core records; -
feature modules are isolated; - environment configuration is documented.

### Phase 3 --- Projects and Tasks

Deliverables: - Projects CRUD; - Project Workspace; - Tasks CRUD; - list
and board views (board may be deferred); - filters and sorting; - task
detail panel; - Overview data integration.

Exit criteria: - project/task journeys work end to end; - data is
consistent across views; - critical CRUD flows are tested.

### Phase 4 --- AI workspace foundation

Deliverables: - AI Tools registry; - AI Models registry; - Agent
Profiles; - role templates; - model/tool preference configuration.

Exit criteria: - user can manage AI configuration without any false
claim of live execution; - agent profiles can reference projects and
knowledge.

### Phase 5 --- Knowledge Hub and MVP hardening

Deliverables: - global and project documents; - Markdown editing; -
search; - import/export decision and implementation; - accessibility and
keyboard navigation; - automated test coverage; - deployment and setup
documentation.

Exit criteria: - MVP acceptance criteria are met; - application is
usable with realistic personal project data; - known limitations are
documented.

### Phase 6 --- Integrations

Potential sequence: 1. GitHub read-only integration. 2. GitHub pull
request and commit references. 3. AI provider usage data where
supported. 4. Local or external session registration adapters. 5.
Additional tools based on actual API capability and user value.

Exit criteria: - permissions are explicit; - tokens/secrets are stored
securely; - sync status and errors are observable; - integration data is
clearly sourced.

### Phase 7 --- Workflow automation

Deliverables: - workflow template schema; - workflow builder; -
execution engine; - step state and logs; - retries and cancellation; -
approval gates; - agent/tool adapters.

Exit criteria: - a workflow can be run, inspected, resumed or cancelled
safely; - failed steps are visible; - consequential actions require
appropriate approval.

### Phase 8 --- Analytics and intelligence

Deliverables: - usage normalization; - cost tracking; - workflow
analytics; - model comparisons; - daily briefing; - configurable
recommendations.

Exit criteria: - every metric has a source and confidence level; -
estimated values are not presented as provider-reported facts.

------------------------------------------------------------------------

## 10. Technical architecture

### 10.1 Recommended stack

  Layer            Recommendation
  ---------------- -----------------------------------------------------------
  Framework        Next.js
  Routing          Pages Router
  Language         JavaScript
  UI               React functional components
  Styling          CSS Modules
  Database         PostgreSQL, optionally Supabase
  Authentication   Supabase Auth if cloud accounts are needed
  Validation       Zod
  Data fetching    TanStack Query where client caching is useful
  Icons            Lucide
  Charts           Recharts when Analytics is implemented
  Drag and drop    dnd-kit when Board/Workflow Builder is implemented
  Hosting          Vercel for web app; separate worker for long-running jobs

Use JavaScript, not TypeScript. Use CSS Modules, not styled-components.
Preserve project ESLint and Stylelint conventions and avoid introducing
a formatter that is not part of the project toolchain.

### 10.2 Architectural boundaries

Recommended logical layers:

1.  **Presentation:** pages, feature components, shared UI.
2.  **Application:** use cases and orchestration of domain operations.
3.  **Domain:** entities, status rules, validation rules.
4.  **Infrastructure:** database repositories, external APIs, provider
    adapters, background jobs.

Avoid placing business logic directly in page components.

### 10.3 External execution architecture

Long-running AI workflows should not run inside a browser component or
depend on a single short-lived request.

Future architecture: - web application submits an execution request; -
backend validates permissions and inputs; - execution record is
created; - worker processes steps; - events/logs are persisted; - UI
subscribes or polls for status; - approvals pause execution until the
user responds.

### 10.4 Integration adapter contract

Each integration should expose a capability-based interface, for
example:

-   `getConnectionStatus`
-   `getCapabilities`
-   `listRepositories`
-   `getPullRequests`
-   `getUsage` (only if supported)
-   `startExecution` (only if supported)
-   `getExecutionStatus` (only if supported)

Do not assume every adapter implements every capability. The UI should
derive available actions from the adapter's declared capabilities.

### 10.5 Suggested source structure

``` text
src/
  components/
    ui/
    layout/
    shared/
  features/
    overview/
    projects/
    tasks/
    ai-tools/
    ai-models/
    ai-agents/
    knowledge/
    sessions/
    workflows/
    integrations/
    analytics/
  services/
    projects/
    tasks/
    github/
    ai-providers/
    integrations/
  hooks/
  lib/
  styles/
  pages/
    index.js
    projects/
    tasks/
    agents/
    sessions/
    workflows/
    models/
    knowledge/
    integrations/
    analytics/
```

Keep feature-specific components, hooks, and styles inside their feature
folders. Shared UI components should remain generic and should not
contain project-specific business rules.

------------------------------------------------------------------------

## 11. Initial domain model

Core entities and their responsibilities:

  Entity               Responsibility
  -------------------- ------------------------------------------------------
  Project              Personal software project and its metadata
  Task                 Unit of planned work
  AI Tool              IDE or AI coding application
  AI Provider          Organization providing models/API
  AI Model             Specific model and capabilities
  Agent Profile        Reusable role, instructions, and configuration
  Agent Execution      One concrete execution of an agent
  Session              External AI work session or manually tracked session
  Workflow             Reusable process definition
  Workflow Step        One step in a workflow
  Workflow Run         One execution of a workflow
  Workflow Step Run    Runtime record for one step
  Knowledge Document   Global or project-specific information
  Integration          External connection and permissions metadata
  Activity Event       Auditable event in the workspace
  Approval             User decision required before execution continues
  Usage Record         Provider-reported or imported usage data

### Important distinctions

-   Agent Profile is not Agent Execution.
-   Workflow is not Workflow Run.
-   AI Tool is not AI Provider.
-   AI Model is not an Agent.
-   Session is not necessarily an Agent Execution.
-   A task can exist without an AI agent.
-   An execution can be associated with a task, project, workflow, and
    session, but these relationships should be explicit.

### Data ownership

DevPilot owns: - projects and tasks created in DevPilot; - agent
profiles and workflow templates; - knowledge documents; - user
preferences; - internal activity and approval records.

External systems own: - repositories, commits, and pull requests in
GitHub; - model/provider usage records; - IDE sessions unless the
external tool exposes supported APIs.

Store external identifiers and synchronized metadata rather than copying
external systems wholesale.

------------------------------------------------------------------------

## 12. Security, privacy, and reliability

Requirements from the beginning:

-   never expose provider API keys in browser code;
-   store secrets server-side using encrypted secret storage;
-   use least-privilege OAuth scopes;
-   validate all server-side inputs;
-   authorize every project/document/task operation;
-   sanitize rendered Markdown and external content;
-   protect against CSRF where applicable;
-   keep audit events for approvals and consequential actions;
-   provide disconnect and credential rotation paths;
-   avoid collecting IDE content unless explicitly supported and
    consented to;
-   define backup/export strategy;
-   handle provider rate limits and transient errors;
-   make long-running jobs idempotent where possible.

For a single-user MVP, authentication can be simplified depending on
deployment model, but authorization boundaries should still be designed
cleanly.

------------------------------------------------------------------------

## 13. Testing and quality strategy

### Unit tests

-   domain validation;
-   task status transitions;
-   project rules;
-   agent profile validation;
-   workflow schema validation when implemented.

### Component tests

-   forms;
-   filters;
-   tables;
-   dialogs;
-   side panels;
-   command palette;
-   empty/loading/error states.

### Integration tests

-   project CRUD;
-   task CRUD;
-   task-project relationships;
-   knowledge CRUD and search;
-   Overview aggregation.

### End-to-end tests

1.  Create a project.
2.  Create a task in the project.
3.  Update task status.
4.  Verify task in global and project views.
5.  Create an agent profile.
6.  Create a project knowledge document.
7.  Refresh and verify persisted state.

### Manual QA checklist

-   keyboard navigation;
-   focus visibility;
-   narrow desktop window behavior;
-   long project names and descriptions;
-   empty database;
-   large task lists;
-   network failure;
-   invalid form inputs;
-   duplicate submissions;
-   theme consistency.

------------------------------------------------------------------------

## 14. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Third-party tools       Session/agent           Capability-based
  expose limited APIs     automation may be       adapters; manual
                          impossible or partial   tracking fallback

  MVP scope expands too   Delayed usable release  Strict
  quickly                                         Must/Should/Could scope

  Dashboard duplicates    Low ongoing value       Focus on cross-tool
  existing tools                                  context and personal
                                                  coordination

  Inaccurate usage/cost   Misleading analytics    Track provenance and
  data                                            confidence

  Long-running executions Failed workflows        Separate worker/queue
  exceed web request                              architecture
  limits                                          

  Knowledge becomes       Poor context quality    Scope, categories,
  disorganized                                    search, document
                                                  ownership

  Too many modules before High maintenance cost   Ship Projects, Tasks,
  core UX is validated                            Overview first

  Credentials are         Security exposure       Server-side secret
  mishandled                                      storage and least
                                                  privilege
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 15. Product success metrics

For a personal tool, prioritize usefulness and reliability over vanity
metrics.

### MVP success indicators

-   time required to create and find a project;
-   time required to capture and locate a task;
-   percentage of active projects with current descriptions and stack;
-   percentage of tasks linked to the correct project;
-   successful completion of core user journeys;
-   number of errors in critical flows;
-   frequency of returning to Overview.

### Post-MVP indicators

-   number of tracked AI sessions;
-   workflow completion rate;
-   percentage of executions requiring manual intervention;
-   cost per successful workflow;
-   time from task creation to completion;
-   integration sync reliability;
-   percentage of metrics with reliable source data.

Do not optimize for the number of agents or workflows configured.
Optimize for less context switching and more reliable completion of
meaningful work.

------------------------------------------------------------------------

## 16. Prioritized backlog

### Epic 1 --- App foundation

-   [ ] Initialize Next.js application.
-   [ ] Configure routing and global styles.
-   [ ] Define design tokens.
-   [ ] Build AppShell.
-   [ ] Build sidebar and topbar.
-   [ ] Add theme switching.
-   [ ] Add reusable UI primitives.
-   [ ] Add error, loading, and empty states.

### Epic 2 --- Projects

-   [ ] Define Project schema.
-   [ ] Build Projects list.
-   [ ] Build create/edit form.
-   [ ] Implement archive/restore.
-   [ ] Build Project Overview.
-   [ ] Build project settings.
-   [ ] Add technology tags and repository URL.

### Epic 3 --- Tasks

-   [ ] Define Task schema.
-   [ ] Build global task list.
-   [ ] Build task create/edit form.
-   [ ] Implement statuses and priorities.
-   [ ] Add project relationship.
-   [ ] Add filters, sorting, and search.
-   [ ] Build task details panel.
-   [ ] Add board view if MVP time allows.

### Epic 4 --- Overview

-   [ ] Aggregate project metrics.
-   [ ] Aggregate task metrics.
-   [ ] Build recent projects section.
-   [ ] Build My Focus section.
-   [ ] Build recent activity.
-   [ ] Add empty states and navigation shortcuts.

### Epic 5 --- AI foundation

-   [ ] Define AI Tool schema.
-   [ ] Build AI Tools registry.
-   [ ] Define AI Provider and AI Model schemas.
-   [ ] Build model registry.
-   [ ] Define Agent Profile schema.
-   [ ] Add role templates.
-   [ ] Build Agent Profile CRUD.

### Epic 6 --- Knowledge Hub

-   [ ] Define Knowledge Document schema.
-   [ ] Implement global/project scopes.
-   [ ] Build document editor.
-   [ ] Add categories.
-   [ ] Add search.
-   [ ] Add document links from project and agent profiles.

### Epic 7 --- MVP hardening

-   [ ] Add validation and server-side authorization.
-   [ ] Add critical unit/integration tests.
-   [ ] Add E2E core journeys.
-   [ ] Verify keyboard and accessibility basics.
-   [ ] Verify persistence and error states.
-   [ ] Add seed data.
-   [ ] Document environment setup.
-   [ ] Deploy MVP.

### Post-MVP epics

-   [ ] GitHub integration.
-   [ ] Session tracking adapters.
-   [ ] Usage data ingestion.
-   [ ] Workflow templates.
-   [ ] Workflow execution engine.
-   [ ] Approval center.
-   [ ] Analytics.
-   [ ] Daily briefing.

------------------------------------------------------------------------

## 17. Recommended implementation order

To minimize rework, implement in this sequence:

1.  Confirm domain model and MVP acceptance criteria.
2.  Create design tokens and AppShell.
3.  Implement Projects data model and CRUD.
4.  Implement Tasks and project relationships.
5.  Build Project Workspace.
6.  Build Overview from persisted data.
7.  Add AI Tool and AI Model registries.
8.  Add Agent Profiles.
9.  Add Knowledge Hub.
10. Add global search and command palette.
11. Complete testing, accessibility, and deployment.
12. Only then begin external integrations and workflow execution.

This sequence ensures that every phase produces a usable product rather
than a collection of disconnected screens.

------------------------------------------------------------------------

## 18. Decisions to confirm before implementation

The plan can proceed with sensible defaults, but these decisions should
be made before committing to infrastructure:

1.  **Deployment model:** local-only, private hosted instance, or public
    hosted app with authentication?
2.  **Persistence:** Supabase-managed PostgreSQL or another PostgreSQL
    deployment?
3.  **Project source of truth:** DevPilot-only projects initially, or
    import/sync from GitHub?
4.  **AI session tracking:** manual registration first, or prioritize a
    specific supported integration?
5.  **Knowledge storage:** database-backed Markdown documents, or
    file-based documents in a repository?
6.  **Initial authentication:** single-user access gate or full
    authentication from the first release?

Recommended defaults for a fast MVP: - private hosted or local
development first; - PostgreSQL/Supabase; - DevPilot owns project/task
metadata; - GitHub repository URL stored manually at first; - manual AI
session tracking deferred or kept optional; - Markdown documents stored
in the database; - simple single-user authentication appropriate to the
deployment model.

------------------------------------------------------------------------

## 19. Definition of done

The MVP is ready for personal daily use when:

-   the user can organize real projects and tasks end to end;
-   Overview provides an accurate picture of that work;
-   AI tools, models, and agent profiles can be configured and reused;
-   project/global knowledge is searchable and persistent;
-   the core experience is consistent with the Linear-inspired design
    direction;
-   the application has clear loading, empty, and error states;
-   critical flows are tested;
-   data can be backed up or exported;
-   setup, deployment, and known limitations are documented;
-   no unsupported third-party capabilities are represented as working
    features.

**Final product direction:** build a reliable personal development
workspace first, then evolve it into an AI orchestration and automation
layer. The value of DevPilot should come from connecting context and
work across tools---not from recreating every tool inside one dashboard.
