// Supabase Auth settings of the web app (ADR-002), from
// NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Both are public
// by design: the anon key only lets a browser talk to Supabase Auth, and the
// API trusts nothing but the signed access token. The service-role key never
// belongs here.
//
// With neither set, sign-in is off: the web app sends no token and relies on
// an API without sign-in: the development auth adapter (local development, the
// E2E suite) or the `local` one (a local installation, ADR-003). An API that
// other machines can reach always requires a token (ADR-002), so a web build
// without these settings cannot reach its data.

export class AuthConfigError extends Error {
  constructor(message) {
    super(`Invalid web configuration: ${message}`);
    this.name = 'AuthConfigError';
  }
}

/**
 * True for a key that bypasses row security and must stay on a server: a new
 * `sb_secret_…` key, or a legacy JWT key whose role is not `anon`.
 */
function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/')));
    return payload.role !== 'anon';
  } catch {
    return false;
  }
}

/**
 * Validates the Supabase settings. Returns `{ url, anonKey }`, or `null` when
 * both are unset (sign-in off). Setting only one of them is an error. The URL
 * must be the project origin (http(s), no path, credentials, query or
 * fragment); https is required in production. A secret (service-role) key is
 * refused, because the value ends up in the browser bundle. Messages never include values.
 */
export function resolveAuthConfig({ url, anonKey } = {}, { nodeEnv = 'development' } = {}) {
  const rawUrl = typeof url === 'string' ? url.trim() : '';
  const rawKey = typeof anonKey === 'string' ? anonKey.trim() : '';

  if (rawUrl === '' && rawKey === '') return null;
  if (rawUrl === '') throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL is required with NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (rawKey === '') throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_ANON_KEY is required with NEXT_PUBLIC_SUPABASE_URL');
  if (isSecretKey(rawKey)) {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_ANON_KEY must be the public anon or publishable key, never a secret or service-role key');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL must be an absolute URL such as https://project.supabase.co');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL must use http or https');
  }
  if (nodeEnv === 'production' && parsed.protocol !== 'https:') {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL must use https in production');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || rawUrl.includes('?') || rawUrl.includes('#')) {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL must not contain credentials, a query or a fragment');
  }
  if (parsed.pathname !== '/') {
    throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL must be the project URL without a path');
  }

  return Object.freeze({ url: parsed.origin, anonKey: rawKey });
}

/**
 * The configured Supabase settings, or null when sign-in is off. Next.js
 * inlines NEXT_PUBLIC_* only for literal `process.env.NAME` reads, as here.
 */
export function getAuthConfig() {
  return resolveAuthConfig(
    {
      url: process.env.NEXT_PUBLIC_SUPABASE_URL,
      anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    },
    { nodeEnv: process.env.NODE_ENV },
  );
}
