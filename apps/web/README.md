# @devpilot/web

The DevPilot web app: Next.js **Pages Router** (`src/pages`, no `app/` directory), JavaScript ESM, React function components, CSS Modules. The design baseline is Product Blueprint §5 (decision D-009).

## Scripts

```bash
pnpm --filter @devpilot/web dev     # http://localhost:3000
pnpm --filter @devpilot/web build   # production build; needs NEXT_PUBLIC_API_BASE_URL
pnpm --filter @devpilot/web start
pnpm --filter @devpilot/web test    # Vitest: configuration, .env loading, design tokens, contrast, components, navigation, preferences, pages and the API client
```

## Configuration

`next.config.js` loads the root `.env` with `src/config/load-root-env.js` (variables already set in the shell or CI win), then validates the variables below. An invalid value stops `next dev`, `next build` and `next start`; the message names the variable, never its value.

| Variable | Default | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000/api/v1` outside production; **required** in production | Absolute `http(s)` URL of the API including `/api/v1`, no credentials, query or fragment. A trailing slash is removed. Inlined into the browser bundle at build time. |

Code reads it with `getApiBaseUrl()` from `src/config/api-config.js`.

## Styles

- `src/styles/tokens.css`: semantic design tokens (Blueprint §5.3): color roles, typography, spacing, radii, shadows, focus ring, motion, layout sizes and z-index layers.
- `src/styles/globals.css`: reset and base styles. Both are imported once, in `src/pages/_app.js`; every other style is a CSS Module.
- **Themes.** Each color token is `light-dark(<light>, <dark>)`. The theme follows the OS (`color-scheme: light dark`); `data-theme="light"` or `data-theme="dark"` on `<html>` forces one. Motion tokens drop to `0ms` under `prefers-reduced-motion`.
- **Accent.** `--color-accent` is a fill (buttons, with `--color-text-on-accent`); `--color-accent-text` is accent-colored text and links on surfaces.
- **Contrast.** `test/tokens.test.js` checks WCAG AA contrast of the text, status and focus pairs in both themes (4.5:1 for text, 3:1 for tertiary text and the focus ring).
- **No raw colors in feature styles.** Stylelint rejects hex colors, named colors and color functions (`rgb()`, `hsl()`, `oklch()`, …) in `*.module.css`: use the tokens.

## Components

Core UI components live in `src/components/<name>/` (one folder per component family, each with its CSS Module) and are exported from `src/components/index.js`.

| Component | Notes |
|---|---|
| `Button` | `variant`: `primary`, `secondary` (default), `ghost`, `danger`; `size`: `md`, `sm`; `loading` disables it and sets `aria-busy`. `type` defaults to `button`. |
| `IconButton` | Icon only; `label` is required (accessible name and tooltip). Default variant `ghost`. |
| `Badge`, `StatusIndicator` | `tone`: `neutral`, `accent`, `success`, `warning`, `danger`, `info`. StatusIndicator always shows its text label next to the dot. |
| `Input`, `Textarea`, `Select` | `label` is required; `hint` and `error` are linked with `aria-describedby`; `error` sets `aria-invalid`. Select takes `options` (`[{ value, label, disabled? }]`) and an optional `placeholder`. |
| `Dialog` | Native modal `<dialog>`: focus is trapped and the page is inert. Controlled with `open`/`onClose` (Escape, close button, backdrop click). Focus goes to the `data-autofocus` element or the first field, and returns to the trigger on close. `dismissible={false}` blocks closing. |
| `ConfirmationDialog` | Confirm/cancel on top of Dialog; focus starts on Cancel; `tone="danger"` for destructive actions; `pending` shows progress and blocks closing. |
| `EmptyState` | Title, description, optional icon and action; `headingLevel` defaults to 2. |
| `Skeleton` | `text` (with `lines`), `block` or `circle`; hidden from assistive technology, so mark the loading region with `aria-busy`. |
| `ToastProvider`, `useToast` | Mounted in `_app.js`. `show({ title, description?, tone?, duration? })` returns an id; `dismiss(id)`. Toasts sit in a polite live region, auto-dismiss after 5 s and pause on hover or focus; `danger` toasts are alerts and stay until dismissed. |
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
- **Request ID.** Every request sends `X-Request-Id: req_<uuid>`; the API reuses it in its logs, the response header and the error envelope. Every error carries the effective `requestId`.
- **Errors.** Failures reject with an `ApiClientError` subclass: `ApiError` (the error envelope: `status`, `code`, `details`, `requestId`), `NetworkError` (no response) or `InvalidResponseError` (not JSON, wrong envelope or data shape, unknown error code). An aborted request rejects with the `AbortError` itself. Branch with `isApiError(error, 'PROJECT_ARCHIVED')`, never on `message`.
- **Error UI.** `describeError(error)` returns `{ message, requestId }`: the message comes from `ERROR_CODE_MESSAGES` (one per contract code; a test fails when a code has none) or from the error kind. Show it with `ErrorState`, or in a toast with the request ID in the description.
- **Auth.** Until DG-5 the API's development adapter needs no credentials, so the client sends none.

## Shell, navigation and preferences

- **Routes.** `src/navigation/navigation.js` holds the sidebar (`NAVIGATION`: MVP routes only, MVP plan §7, grouped as in Blueprint §4) and the breadcrumb trail of each page pattern (`breadcrumbsFor(pathname, query)`). Add a page there when you add a route.
- **Pages.** Every MVP route has a page in `src/pages`. Pages whose feature is not built yet render `PlaceholderPage` (`src/layouts/`): a title and an empty state, no actions. Unknown paths render `404.js` inside the shell.
- **Preferences.** `src/preferences/preferences.js` defines the theme (`data-theme`: `system`, `light`, `dark`) and sidebar (`data-sidebar`: `expanded`, `collapsed`) preferences. Each is stored in `localStorage` (`devpilot.theme`, `devpilot.sidebar`) and mirrored as an attribute on `<html>` that CSS reads. An inline script in `_document.js` applies the stored values before the first paint, so a reload shows them without a flash; read and change them in components with `usePreference()`.

Keyboard focus is shown by the global `:focus-visible` ring (`globals.css`). An open modal dialog makes everything outside it inert, toasts included: report a failure of an action started in a dialog inside the dialog, not with a toast.

Component tests use Testing Library in jsdom (`// @vitest-environment jsdom` at the top of the file). jsdom has no `HTMLDialogElement.showModal()`; `test/setup.js` adds a minimal shim, so the browser's own focus trapping and Escape handling are not covered by these tests.

## Lint

The root `eslint.config.js` applies browser globals, JSX, `eslint-plugin-react-hooks` and `@next/eslint-plugin-next` (recommended and Core Web Vitals) to `apps/web`.
