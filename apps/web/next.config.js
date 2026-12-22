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
if (!authConfig && process.env.NODE_ENV === 'production') {
  console.warn(
    'Warning: sign-in is off, because NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
      'A production API will answer 401 to every request from this build.',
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
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
  // Agent instructions live in the repository's CLAUDE.md; do not let
  // `next dev` write an AGENTS.md into the app.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
