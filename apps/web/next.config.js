// Next.js configuration. Pages Router only (src/pages; no `app/` directory).
import { existsSync } from 'node:fs';

import { getApiBaseUrl } from './src/config/api-config.js';

// The monorepo keeps one .env at the root (see .env.example). Next.js reads
// .env files from apps/web only, so load the root one here. Variables that are
// already set (shell, CI) win over the file.
const rootEnvFile = new URL('../../.env', import.meta.url);
if (existsSync(rootEnvFile)) process.loadEnvFile(rootEnvFile);

// Fail fast: `next build` and `next start` stop with a clear message when
// NEXT_PUBLIC_API_BASE_URL is missing (production) or malformed.
getApiBaseUrl();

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
