// Next.js configuration. Pages Router only (src/pages; no `app/` directory).
import { getApiBaseUrl } from './src/config/api-config.js';
import { getAuthConfig } from './src/config/auth-config.js';
import { loadRootEnv } from './src/config/load-root-env.js';

loadRootEnv();

// Fail fast: `next dev`, `next build` and `next start` stop with a clear
// message when NEXT_PUBLIC_API_BASE_URL is missing (production) or malformed,
// or when the Supabase sign-in settings are incomplete or malformed.
getApiBaseUrl();
getAuthConfig();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Agent instructions live in the repository's CLAUDE.md; do not let
  // `next dev` write an AGENTS.md into the app.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
