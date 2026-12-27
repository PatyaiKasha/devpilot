# @devpilot/web

The DevPilot web app: Next.js **Pages Router** (`src/pages`, no `app/` directory), JavaScript ESM, React function components, CSS Modules. The design baseline is Product Blueprint §5 (decision D-009).

## Scripts

```bash
pnpm --filter @devpilot/web dev     # http://localhost:3000
pnpm --filter @devpilot/web build   # production build; needs NEXT_PUBLIC_API_BASE_URL
pnpm --filter @devpilot/web start
pnpm --filter @devpilot/web test    # Vitest: configuration, .env loading, design tokens, contrast, components, navigation, preferences, pages, the API client and the Projects, Tasks, AI Tools and AI Models screens
```

## Configuration

`next.config.js` loads the root `.env` with `src/config/load-root-env.js` (variables already set in the shell or CI win), then validates the variables below. An invalid value stops `next dev`, `next build` and `next start`; the message names the variable, never its value.

| Variable | Default | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000/api/v1` outside production; **required** in production | Absolute `http(s)` URL of the API including `/api/v1`, no credentials, query or fragment. A trailing slash is removed. Inlined into the browser bundle at build time. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | empty: sign-in off | Supabase project URL (origin only, https in production) and anon key, both public. Set both or neither. With neither, the app sends no token and relies on an API without sign-in: the development adapter (local development, E2E) or the `local` one (local installation). A secret or service-role key stops the build. A production build with sign-in off prints a warning. |

`DEVPILOT_WEB_DIST_DIR` changes the build folder (default `.next`). Only the [local installation](../../docs/05-LOCAL_INSTALLATION.md) sets it, to `.next-local`, so that other builds do not replace its own. `dev` and `start` listen on `127.0.0.1` only.

Code reads it with `getApiBaseUrl()` from `src/config/api-config.js`.

## Styles

- `src/styles/tokens.css`: semantic design tokens (Blueprint §5.3): color roles, typography, spacing, radii, shadows, focus ring, motion, layout sizes and z-index layers.
- `src/styles/globals.css`: reset and base styles. Both are imported once, in `src/pages/_app.js`; every other style is a CSS Module.
- `public/favicon.svg`: the sidebar logo as the browser tab icon, linked in `src/pages/_document.js`. It cannot read the tokens: when `--color-accent` changes, change its fill too.
- **Themes.** Each color token is `light-dark(<light>, <dark>)`. The theme follows the OS (`color-scheme: light dark`); `data-theme="light"` or `data-theme="dark"` on `<html>` forces one. Motion tokens drop to `0ms` under `prefers-reduced-motion`.
- **Accent.** `--color-accent` is a fill (buttons, with `--color-text-on-accent`); `--color-accent-text` is accent-colored text and links on surfaces.
- **Contrast.** `test/tokens.test.js` checks WCAG AA contrast of the text, status and focus pairs in both themes (4.5:1 for text, 3:1 for tertiary text and the focus ring).
- **No raw colors in feature styles.** Stylelint rejects hex colors, named colors and color functions (`rgb()`, `hsl()`, `oklch()`, …) in `*.module.css`: use the tokens.

## Components

Core UI components live in `src/components/<name>/` (one folder per component family, each with its CSS Module) and are exported from `src/components/index.js`.

| Component | Notes |
|---|---|
| `Button` | `variant`: `primary`, `secondary` (default), `ghost`, `danger`; `size`: `md`, `sm`; `loading` disables it and sets `aria-busy`. `type` defaults to `button`. |
| `ButtonLink` | A Next.js `Link` styled as a Button (`variant`, `size`): use it for navigation such as "New project", and Button for actions. |
| `IconButton` | Icon only; `label` is required (accessible name and tooltip). Default variant `ghost`. |
| `Badge`, `StatusIndicator` | `tone`: `neutral`, `accent`, `success`, `warning`, `danger`, `info`. StatusIndicator always shows its text label next to the dot. |
| `Input`, `Textarea`, `Select` | `label` is required; `hint` and `error` are linked with `aria-describedby`; `error` sets `aria-invalid`. `hideLabel` keeps the label for screen readers only (a control in a table row). Select takes `options` (`[{ value, label, disabled? }]`) and an optional `placeholder`. |
| `Checkbox` | A box with its label on the same line; `hint` and `error` as for Input. Other props (`checked`, `onChange`, `name`) go to the `<input type="checkbox">`. |
| `SearchInput` | A list search box (`role="search"`): `onSearch(q)` gets the trimmed text (undefined when empty) 300 ms after typing stops or at once on Enter, only when it differs from `value`. |
| `SuggestListInput` | A list of names as chips, each with a remove button, and an input that suggests from `suggestions` (strings, best first). Enter or a click takes the highlighted match, Escape closes the list; a comma, Enter or leaving the field makes a chip of any other text. Backspace in the empty input removes the last chip. `value` and `onValueChange(text)` hold the whole list as comma-separated text, with the text that is not a chip yet. |
| `Dialog` | Native modal `<dialog>`: focus is trapped and the page is inert. Controlled with `open`/`onClose` (Escape, close button, backdrop click). Focus goes to the `data-autofocus` element or the first field, and returns to the trigger on close. `dismissible={false}` blocks closing. `placement="side"` shows it as a full-height panel on the right. |
| `ConfirmationDialog` | Confirm/cancel on top of Dialog; focus starts on Cancel; `tone="danger"` for destructive actions; `pending` shows progress and blocks closing. |
| `EmptyState` | Title, description, optional icon and action; `headingLevel` defaults to 2. |
| `Skeleton` | `text` (with `lines`), `block` or `circle`; hidden from assistive technology, so mark the loading region with `aria-busy`. |
| `ToastProvider`, `useToast` | Mounted in `_app.js`. `show({ title, description?, tone?, duration? })` returns an id; `dismiss(id)`. Toasts sit in a polite live region, auto-dismiss after 5 s and pause on hover or focus; `danger` toasts are alerts and stay until dismissed. |
| `Pagination` | Previous / Next and "Page X of Y" for a list `meta`; renders nothing on a single page. `onPageChange(page)`. |
| `PageHeader` | The page's `<h1>` with optional `description`, `actions` and `breadcrumbs`. |
| `AppShell` | Mounted in `_app.js` around every page: Sidebar, Topbar and `<main id="main-content">`, with a "Skip to content" link first. Props: `navigation`, `currentPath`, `breadcrumbs`, `topbarActions`. |
| `Sidebar` | Collapsible primary navigation. The current page's item has `aria-current="page"`, the item above a nested page `aria-current="true"`. Collapsed it shows icons only; labels stay the accessible names and become tooltips. |
| `Topbar` | Breadcrumbs (`[{ label, href }]`, the last is the current page) and actions on the right. |
| `ThemeSwitcher` | System / Light / Dark as a native radio group (arrow keys work). Controlled: `value`, `onChange`. |
| `ErrorState` | A failed request in place of its content: message chosen by error code, the request ID for support, optional `onRetry` ("Try again"). Rendered as an alert; `headingLevel` defaults to 2. |

## API client

`src/api/` talks to the API at `NEXT_PUBLIC_API_BASE_URL` (contract §3). Import from `src/api/index.js`.

- **Calls.** `getApiClient()` returns the shared client; `createApiClient({ baseUrl, fetch })` makes one for tests. `get`, `post`, `patch` and `delete(path, { schema, query, body, signal, requestId })` resolve to `data` of the `{ data }` envelope (or `undefined` on 204); `list(path, { itemSchema, … })` resolves to `{ data, meta }`. Pass the response schemas from `@devpilot/contracts`: never define DTOs in the web app. A response that does not match its schema is an error, not a silent pass.
- **Paths and queries.** Build paths with ``apiPath`/projects/${id}/archive` ``, which encodes each value as one segment. `query` takes strings, numbers, booleans and `null` (sent as the literal `null`, G-09); `undefined` is left out; arrays are rejected (no repeated parameters in v1).
- **Authentication** (ADR-002). `getApiClient()` sends the Supabase access token as `Authorization: Bearer <token>` and, when the API answers `401`, ends the local session so the app returns to sign-in. `createApiClient({ getAccessToken, onUnauthorized })` takes both as options.
- **Request ID.** Every request sends `X-Request-Id: req_<uuid>`; the API reuses it in its logs, the response header and the error envelope. Every error carries the effective `requestId`.
- **Errors.** Failures reject with an `ApiClientError` subclass: `ApiError` (the error envelope: `status`, `code`, `details`, `requestId`), `NetworkError` (no response) or `InvalidResponseError` (not JSON, wrong envelope or data shape, unknown error code). An aborted request rejects with the `AbortError` itself. Branch with `isApiError(error, 'PROJECT_ARCHIVED')`, never on `message`.
- **Error UI.** `describeError(error)` returns `{ message, requestId }`: the message comes from `ERROR_CODE_MESSAGES` (one per contract code; a test fails when a code has none) or from the error kind. Show it with `ErrorState`, or in a toast with the request ID in the description.
- **Auth.** Until DG-5 the API's development adapter needs no credentials, so the client sends none.

## Shell, navigation and preferences

- **Routes.** `src/navigation/navigation.js` holds the sidebar (`NAVIGATION`: the MVP routes, MVP plan §7, grouped as in Blueprint §4, and Runs) and the breadcrumb trail of each page pattern (`breadcrumbsFor(pathname, query)`). Add a page there when you add a route.
- **Pages.** Every MVP route has a page in `src/pages`; all of them are built. A future route whose feature is not built must not offer actions that do nothing. Unknown paths render `404.js` inside the shell.
- **Features.** A built feature lives in `src/features/<name>/` (MVP plan §5.3): its API calls, helpers and components. Pages compose them.
- **Preferences.** `src/preferences/preferences.js` defines the theme (`data-theme`: `system`, `light`, `dark`) and sidebar (`data-sidebar`: `expanded`, `collapsed`) preferences. Each is stored in `localStorage` (`devpilot.theme`, `devpilot.sidebar`) and mirrored as an attribute on `<html>` that CSS reads. An inline script in `_document.js` applies the stored values before the first paint, so a reload shows them without a flash; read and change them in components with `usePreference()`.

Keyboard focus is shown by the global `:focus-visible` ring (`globals.css`). An open modal dialog makes everything outside it inert, toasts included: report a failure of an action started in a dialog inside the dialog, not with a toast.

## Security

- `next.config.js` sends `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy` with every page.
- Only `NEXT_PUBLIC_*` variables reach the browser. `e2e/client-bundle.spec.js` builds the app with recognizable values in the server-only variables and checks that none is in the client bundle or the prerendered pages.
- The app sets no cookies: the Supabase session is in `localStorage` and the API gets a Bearer token.

## Sign-in

`src/auth/` (ADR-002, D-013). `AuthProvider` in `_app.js` holds the Supabase session (`useAuth()`: `status`, `email`, `signIn`, `signOut`); the Supabase client (`auth-client.js`) is only used for `auth`, never for data. `AuthGate` renders the shell only for a signed-in user, and sends anyone else to `/sign-in`, remembering the current path in `sessionStorage` (`return-path.js`), so no link can choose where sign-in redirects. The sign-in page (`publicPage`, outside the shell) has email and password only: no signup or password reset, since the single account is managed in Supabase. After sign-in it returns to that path when it is a same-origin path (`safeNextPath`), else the Overview. "Sign out" in the Topbar ends the local session. With sign-in off (no Supabase settings) the gate lets everything through and the sign-in page redirects to the Overview.

Component tests use Testing Library in jsdom (`// @vitest-environment jsdom` at the top of the file). jsdom has no `HTMLDialogElement.showModal()`; `test/setup.js` adds a minimal shim, so the browser's own focus trapping and Escape handling are not covered by these tests.

## Loading data

`useApiResource(key, load)` (`src/hooks/`) loads server data for a page: `load(signal)` runs for each `key` (a string; `null` waits, for example until `router.isReady`), the request of a previous key is aborted and its result never shown. It returns `{ status: 'loading' | 'success' | 'error', data, error, reload, setData }`. There is no client cache or global store (MVP plan §5.4): after a mutation, put the returned resource in with `setData` (or `setData((current) => next)` for changes that may overlap), or `reload()`.

`useEditFocus(editing)` keeps the keyboard focus on a page that swaps its content for an edit form in place. `useHydrated()` is false until React has hydrated the page: use it when content depends on `router.isReady` alone, so the first render matches the prerendered HTML.

## Projects (S1)

`src/features/projects/` implements contract §8.1 on four pages:

| Route | Page |
|---|---|
| `/projects` | List: search (`q`, applied 300 ms after typing or on Enter), status filter (`active` by default, `archived`, `all`), sort (`name`, `createdAt`, `updatedAt` in both orders), pagination. The state is the URL query (`project-list-query.js`): defaults are left out, invalid values fall back to the default. Empty states: first use, no search match, empty archive, a page past the end. |
| `/projects/new` | Create form. On success, the project page opens. |
| `/projects/[projectId]` | Overview: description, status, tech stack, repository, instructions, dates, recent tasks. With a repository on `github.com` also the **GitHub** panel (`project-github.js`, ADR-006): open pull requests, open issues and latest commits, **Refresh**, and the time of loading. An archived project shows a notice with Restore. |
| `/projects/[projectId]/settings` | Edit form (sends only the changed fields) and Archive / Restore. An archived project's form is read-only until it is restored (G-07). |

- **Form.** `project-form-values.js` validates with the contract's `createProjectInputSchema`, so the form accepts exactly what the API accepts; messages are written per field. Tech stack is comma-separated text in the form's values, shown as chips with suggestions (`tech-stack-suggestions.js`): the names in the user's projects, most used first, then a built-in list. The projects are loaded when the field gets the focus; if that fails, the built-in names remain. A `VALIDATION_ERROR` from the API marks the fields in `details[].field`; other failures show with their request ID.
- **Archive and restore** need confirmation. `ALREADY_ARCHIVED` / `NOT_ARCHIVED` mean the page was out of date: it reloads the project and says so in a toast. Other failures stay in the dialog.
- **Not here (contract §8.1 has no such parameter):** technology filter, grid view, sort by status, and choosing a status on create; Blueprint §6.2 lists them. Recent tasks on the overview come with S2/S3.
- **Local folder.** **Browse…** opens `folder-dialog.js`, which walks through the folders that the API allows (contract §7.9). Only a Git working tree can be chosen; the API checks the path again on save.
- **Tests.** `test/projects/` runs the pages against an in-memory fake of the endpoints (`fake-projects-api.js`) behind a fake `fetch`, through the real API client and response schemas. A `RouterContext` provider lets `next/link` fill `[projectId]` as in the app.

## Tasks (S2)

`src/features/tasks/` implements contract §8.2. `TaskWorkspace` (toolbar, list, create/edit panel, archive, delete) serves two pages:

| Route | Page |
|---|---|
| `/tasks` | Every task: search (`q`), filters for project (any, **No project** = `projectId=null`, G-09, or one project), status, priority and due date range (`dueAfter`/`dueBefore`, inclusive, G-10), sort (updated, created, due date, priority in both orders), pagination. Filters combine; **Clear filters** resets them and keeps the sort. |
| `/projects/[projectId]/tasks` | The project's tasks, the same controls without the project filter. **New task** preselects the project. An archived project shows a notice with Restore and no New task (contract §7.2); its tasks stay editable. |

- **List state** is the URL query (`task-list-query.js`), as for Projects. On a project tab the project comes from the route and is never read as a filter.
- **Import from Jira** (`jira-import-dialog.js`, ADR-007) reads one issue through the API and opens the create panel with its values. Above the form, `jira-import-notice.js` links the issue and says what was cut or left out, and whether the issue was imported before. Nothing is saved until the form is. If the issue was imported before, saving a valid form asks first (`repeated-import-dialog.js`, D-024): open the existing task, create another one, or go back to the form.
- **Projects** for names, the filter and the form come from one `GET /projects` page of 100 (`features/projects/use-project-choices.js`, shared with Knowledge and Overview). The form offers active projects only; a task keeps its current project even if that project was archived.
- **Create and edit** happen in a side panel (`Dialog placement="side"`). The form validates with `createTaskInputSchema`; edit sends only the changed fields. `PROJECT_NOT_FOUND` / `PROJECT_ARCHIVED` mark the Project field. Status is not in the form: it changes through its own endpoint.
- **Labels** are chips (`SuggestListInput`) with suggestions from `useRecentNames` (`src/hooks/`): the labels of the 100 most recently updated tasks, the most used first, loaded when the field gets the focus. Tags of a knowledge document work the same way.
- **Inline status and priority** in each row (`PATCH /tasks/:id/status`, `PATCH /tasks/:id`): the row updates when the API answers; a failure keeps the old value and shows a toast with the request ID.
- **Done and cancelled** tasks look the same in both lists (muted, struck through); an open task past its due date is marked Overdue.
- **Archive** asks first and says there is no restore in v1 (G-06). `ALREADY_ARCHIVED` refreshes the list.
- **Delete** (`task-delete-dialog.js`, D-025) is in each row and in the edit panel, and asks first; it is permanent and keeps the runs of the task. An unfinished run (`TASK_IN_USE`) is explained in the dialog; a task that is already gone refreshes the list.
- **Not here:** board view, drag-and-drop ordering (`sortBy=position` has no UI), task duplication and activity history (Blueprint §6.4), an archived-tasks filter (G-06).
- **Tests.** `test/tasks/` runs both pages against an in-memory fake of the Tasks endpoints plus the Projects fake (`fake-tasks-api.js`).

## AI Tools (S4)

`src/features/ai-tools/` implements contract §8.3 on `/tools`. `AiToolRegistry` holds the toolbar, the list and the add/edit panel.

- **List:** search (`q`, name or description), filters for category and state (`isEnabled`), sort (updated, created, name in both orders), pagination. The state is the URL query (`ai-tool-list-query.js`), as for Projects and Tasks.
- **Create and edit** in a side panel. The form validates with `createAiToolInputSchema` (name and category required, website HTTP(S) only, `isEnabled` on by default); edit sends only the changed fields.
- **Enable / Disable** in each row (`PATCH /ai-tools/:id` with `isEnabled`): the row updates when the API answers; a failure keeps the old state and shows a toast with the request ID.
- **Registry only** (contract §6, architecture §6.3): the page says DevPilot does not connect to the tools, the state reads Enabled / Disabled (never connected, online or live), and the form has no field for keys or secrets. The website opens the tool's own site in a new tab.
- **Not here:** delete (none in v1), a single-tool page (`GET /ai-tools/:id` is not used: the list holds every field).
- **Tests.** `test/ai-tools/` runs the page against an in-memory fake of the AI Tools endpoints (`fake-ai-tools-api.js`).

## AI Models (S4)

`src/features/ai-models/` implements contract §8.4 and §8.5 on `/models`. `AiModelCatalog` holds two sections and their side panels:

- **Providers:** one `GET /ai-providers` page of 100, by name (a note says so when there are more); add and edit in a side panel (name, website, notes). The same list feeds the provider filter, the model form and the group headings.
- **Models:** search (`q`), filters for provider and preferred, sort (updated, created, name), pagination, kept in the URL (`ai-model-list-query.js`). Each page of models is grouped by provider (by provider name; models keep the list order inside a group). New model is offered once a provider exists.
- **Model form:** provider, name, model key, description, capabilities (comma-separated), context window, input and output price per 1M tokens, currency (upper-cased, default USD), notes, preferred. Validated with `createAiModelInputSchema` (G-04, G-15, G-18); edit sends only the changed fields. `PROVIDER_NOT_FOUND` marks the Provider field.
- **Unknown is not zero** (contract §7.5): an empty price or context window is sent as `null` and shown as *unknown*; a recorded 0 shows as `$0.00`. Prices use the model's currency (`Intl`, with the bare code for currencies `Intl` does not know).
- **Preferred** is set or cleared in place (`PATCH /ai-models/:id` with `isPreferred`); the list then reloads, as the API cleared the previous preferred model.
- **Catalog only** (architecture §6.4): the page says DevPilot does not connect to providers or models and that prices are the user's own values, not live data. No key or credential fields.
- **Shared form flow:** `use-catalog-form.js` (validate, submit, map API errors to fields, focus the first invalid field) serves both forms.
- **Not here:** delete (none in v1), a single-model page.
- **Tests.** `test/ai-models/` runs the page against an in-memory fake of both catalogs (`fake-ai-catalog-api.js`), which keeps one preferred model as the API does.

## Knowledge (S5)

`src/features/knowledge/` implements contract §8.7. `KnowledgeWorkspace` (toolbar, list, archive) serves the two lists; a document is read and edited on its own page:

| Route | Page |
|---|---|
| `/knowledge` | Knowledge Hub: every document, global and project ones. Search (`q`, title or content), filters for scope (all, **Global only** = `projectId=null`, or one project) and category, sort (updated, created, title), pagination. |
| `/projects/[projectId]/knowledge` | The project's documents, the same controls without the scope filter. **New document** preselects the project; an archived project shows a notice and no New document. |
| `/knowledge/new` | The editor. `?projectId=…` preselects a project; otherwise the document starts global. Creating opens the document page. |
| `/knowledge/[documentId]` | The rendered document with its details (scope, category, tags, created, updated), **Edit** (the same form, in place) and **Archive**. An archived document is read-only. |

- **Scope** is never sent: the form's Scope field sets `projectId` (null = global), and `scope` follows from it (contract §6). New documents go to active projects only; a document keeps its current project even if that project was archived.
- **Markdown** is stored as source and rendered by `MarkdownView` (`react-markdown` + `remark-gfm` + `rehype-sanitize`): no HTML string is ever injected, raw HTML in the source is dropped, unsafe URLs (`javascript:`, `data:`) are removed, ids are prefixed, external links open in a new tab without the opener. Document headings start at `<h2>`, below the page title. The editor has a Write / Preview switch that uses the same renderer.
- **Form:** validated with `createKnowledgeDocumentInputSchema`; edit sends only the changed fields. `PROJECT_NOT_FOUND` / `PROJECT_ARCHIVED` mark the Scope field.
- **Archive** asks first and says there is no restore in v1 (G-06). From the document page it returns to the document's list.
- **Not here:** delete (none in v1), an archived-documents filter, links from agent profiles (S6), global search (S7).
- **Tests.** `test/knowledge/` runs the four pages against an in-memory fake of the Knowledge endpoints plus the Projects fake (`fake-knowledge-api.js`); `markdown-view.test.js` checks the sanitized rendering.

## Agent Profiles (S6)

`src/features/agent-profiles/` implements contract §8.6. A profile is a saved configuration, never a running agent: every screen says so (`CONFIGURATION_NOTICE`), **Enabled** means "can be selected for a run", and no control starts, runs or stops anything. The page of an enabled profile links to the form of a new run.

| Route | Page |
|---|---|
| `/agents` | The profiles. Search (`q`: name, description, instructions), filters for role (exact and case-sensitive, G-20) and state, sort (updated, created, name), pagination. **Duplicate** and **Enable / Disable** work in place. |
| `/agents/new` | The editor. **Start from** fills it from an existing profile, such as a starter profile (`?from=<profileId>`): the name is left empty, the copy starts enabled, and references that cannot be added (archived projects or documents, unknown tool or model) are dropped. Creating opens the profile page. |
| `/agents/[profileId]` | The configuration: instructions (plain text), projects and documents by name, and details (role, state, preferred tool and model, capabilities, dates). **Edit** (the same form, in place), **Duplicate** (opens the copy), **Enable / Disable**, **Use as template**. |

- **References.** `useReferenceChoices()` loads tools, models (with provider names), projects and non-archived knowledge documents, one page of 100 each. The form offers active projects only (G-08); a stored reference that is no longer offered (an archived project, an archived document) stays ticked and named as such until the user unticks it, so saving never drops it silently. Reference arrays are compared as sets: ticking the same items in another order is no change.
- **Form:** validated with `createAgentProfileInputSchema`; edit sends only the changed fields, a changed array whole (contract §7.6). `INVALID_REFERENCE` details (`projectIds.2`, `not_found` / `archived`) mark the field and the refused items.
- **Not here:** archive or delete (none in v1), runs (see below), global search (S7).
- **Tests.** `test/agent-profiles/` runs the three pages against an in-memory fake of the Agent Profiles endpoints with the tools, catalog, knowledge and projects fakes behind it (`fake-agent-profiles-api.js`).

## Runs (agent executions, ADR-005)

`src/features/runs/` implements contract §8.10. The screens say "run", the API "execution".

| Route | Page |
|---|---|
| `/runs` | The runs: filters for project, profile and status, sort, pagination, kept in the URL (`run-list-query.js`). `?taskId=` comes from a task's panel. The list does not poll; **Refresh** reads it again. |
| `/runs/new` | The form. `?projectId=`, `?agentProfileId=`, `?taskId=` and `?agents=<id>:edit,<id>:read` fill it in (links from a project, an enabled profile, a task and an earlier run); what cannot be used is left out, and the form says so. It offers active projects, enabled profiles, and the open tasks of the project or without one. It says what a run needs and does before it starts. |
| `/runs/[executionId]` | One run: status and **Cancel run**, request, result, changes with **Commit changes** below the diff, events, details. |

- **Polling** (`use-run.js`): one request at a time, the next one 1.5 s after the last answer, at once while `hasMore` is true, until the status is final. A failed poll is repeated after a longer pause, and the page says that it may be out of date. Leaving the page aborts it. The run itself is read again only when its status changed, and while its commit is `requested` or a message for it is being written.
- **Worker** (`use-worker-state.js`, D-020): a warning on the list, on the form, on a queued run and on a commit that waits, only while the worker is known to be stopped. If the state cannot be read, a waiting run or commit says that the worker may not be running, and the list and the form say nothing. Starting a run stays possible. The state is read again every 3 s while a run or commit waits, with **Refresh** on the list, and when the window gets the focus back.
- **Review** (`run-changes.js`): changed files and diff, also for failed and cancelled runs. `runsLater(path)` (`files-that-run-later.js`) marks files that a tool can run later, or that decide what runs; they come first. It works by name: extend the rules and their test together.
- **Commit** (`run-commit.js`, D-018): below the diff, and only when the diff has loaded. The dialog has the message, the number of files, the ones that run later and, for a run that did not complete, its status. The message starts with the one suggested from the changes (`commit.suggestion`, D-022), else with the title of the task or the first line of the request. The dialog says when Claude Code wrote it or is still writing it, and never replaces what the owner typed. The worker makes the commit; the page shows the hash or why it was refused.
- **Result** (`run-result.js`, `result-markdown.js`): the only text of the agent that is formatted, and only in part: paragraphs, headings, lists, emphasis, code and tables. `remarkResult` is an allowlist; everything else (images, raw HTML, quotes, footnotes, reference links) stays visible as its source, and nothing is loaded. Links are not clickable: the text is followed by the full address. A result beyond `FORMAT_LIMITS` is shown as it was written, because parsing would block the page. Do not use `MarkdownView` here: it is for documents of the owner.
- **All other text from the agent and from files** (events, file names, the diff, worker messages) is always a React text node: no HTML, no Markdown. In both, `visibleText` spells out control, zero-width and direction characters, which could make a change look like something else.
- **Other agents** (`agents-picker.js`, `run-agents.js`, ADR-008): the owner adds up to 6 enabled profiles, each "read only" until "Can edit files" is ticked. The agent of the run cannot be one of them: choosing it takes it out of the list. The time limit changes between 15 and 30 minutes with the first and the last agent, until the owner edits it. `422 AGENT_PROFILE_DISABLED` does not name the profile, so with added agents its message blames none.
- **Who did what** (`event-groups.js`, `run-events.js`): each start of an added agent (`agentCall`) is a `<details>` group, placed where it started, with the request, the steps and the report. The heading says who started whom, and the steps of the main agent carry its name. The number of the call decides, not the order, because calls can be mixed. The names come from `run.agents`, the copies made at creation. Groups start open, and React never changes `open` later, so a closed one stays closed when new events come.
- **Focus:** new events never move it. When the Cancel button disappears while it has the focus, the focus goes to the Status section; after a commit request it goes to the Commit section.
- **Not here:** approval questions, commands, resuming a run, pushing or reverting, choosing single files for a commit.
- **Tests.** `test/runs/` runs the pages against an in-memory fake of the endpoints (`fake-runs-api.js`), where the test plays the worker. `e2e/runs.spec.js` uses the real API and worker with a fake CLI.

## Lint

The root `eslint.config.js` applies browser globals, JSX, `eslint-plugin-react-hooks` and `@next/eslint-plugin-next` (recommended and Core Web Vitals) to `apps/web`.
