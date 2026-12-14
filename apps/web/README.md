# @devpilot/web

The DevPilot web app: Next.js **Pages Router** (`src/pages`, no `app/` directory), JavaScript ESM, React function components, CSS Modules. The design baseline is Product Blueprint §5 (decision D-009).

## Scripts

```bash
pnpm --filter @devpilot/web dev     # http://localhost:3000
pnpm --filter @devpilot/web build   # production build; needs NEXT_PUBLIC_API_BASE_URL
pnpm --filter @devpilot/web start
pnpm --filter @devpilot/web test    # Vitest: configuration, .env loading, design tokens and contrast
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

## Lint

The root `eslint.config.js` applies browser globals, JSX, `eslint-plugin-react-hooks` and `@next/eslint-plugin-next` (recommended and Core Web Vitals) to `apps/web`.
