// Next.js configuration. Pages Router only (src/pages; no `app/` directory).
import { getApiBaseUrl } from './src/config/api-config.js';
import { getAuthConfig } from './src/config/auth-config.js';
import { loadRootEnv } from './src/config/load-root-env.js';

loadRootEnv();

// Fail fast: `next dev`, `next build` and `next start` stop with a clear
// message when NEXT_PUBLIC_API_BASE_URL is missing (production) or malformed,
// or when the Supabase sign-in settings are incomplete or malformed.
getApiBaseUrl();
const authConfig = getAuthConfig();
if (!authConfig && process.env.NODE_ENV === 'production' && !process.env.DEVPILOT_WEB_DIST_DIR) {
  console.warn(
    'Warning: sign-in is off, because NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
      'Only the API of a local installation (AUTH_ADAPTER=local) accepts requests from this build.',
  );
}

/** Sent with every page: no framing by other sites, no MIME sniffing, no paths in cross-site referrers. */
const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The local installation (scripts/local/) keeps its build apart, so `pnpm build`
  // and the E2E run, which build for another API address, never replace it.
  distDir: process.env.DEVPILOT_WEB_DIST_DIR || '.next',
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
  // Agent instructions live in the repository's CLAUDE.md; do not let
  // `next dev` write an AGENTS.md into the app.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
