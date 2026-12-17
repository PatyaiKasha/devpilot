// Supabase Auth settings of the web app (ADR-002), from
// NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Both are public
// by design: the anon key only lets a browser talk to Supabase Auth, and the
// API trusts nothing but the signed access token. The service-role key never
// belongs here.
//
// With neither set, sign-in is off: the web app sends no token and relies on
// the API's development auth adapter. That is how local development and the
// E2E suite run. A production API always requires a token (ADR-002), so a web
// build without these settings cannot reach a production API's data.

export class AuthConfigError extends Error {
  constructor(message) {
    super(`Invalid web configuration: ${message}`);
    this.name = 'AuthConfigError';
  }
}

/**
 * Validates the Supabase settings. Returns `{ url, anonKey }`, or `null` when
 * both are unset (sign-in off). Setting only one of them is an error. The URL
 * must be the project origin (http(s), no path, credentials, query or
 * fragment); https is required in production. Messages never include values.
 */
export function resolveAuthConfig({ url, anonKey } = {}, { nodeEnv = 'development' } = {}) {
  const rawUrl = typeof url === 'string' ? url.trim() : '';
  const rawKey = typeof anonKey === 'string' ? anonKey.trim() : '';

  if (rawUrl === '' && rawKey === '') return null;
  if (rawUrl === '') throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_URL is required with NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (rawKey === '') throw new AuthConfigError('NEXT_PUBLIC_SUPABASE_ANON_KEY is required with NEXT_PUBLIC_SUPABASE_URL');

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
