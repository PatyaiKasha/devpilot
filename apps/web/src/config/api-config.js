// API base URL of the DevPilot backend, from NEXT_PUBLIC_API_BASE_URL.
// Next.js inlines NEXT_PUBLIC_* variables at build time, so the value is read
// with a literal `process.env.NEXT_PUBLIC_API_BASE_URL` access (see below).

/** Used in development and test when the variable is unset. */
export const DEFAULT_API_BASE_URL = 'http://localhost:4000/api/v1';

export class ApiConfigError extends Error {
  constructor(message) {
    super(`Invalid web configuration: NEXT_PUBLIC_API_BASE_URL ${message}`);
    this.name = 'ApiConfigError';
  }
}

/**
 * Validates and normalizes the API base URL.
 * Accepts an absolute http(s) URL without credentials, query or fragment and
 * returns it without a trailing slash. An unset or empty value falls back to
 * DEFAULT_API_BASE_URL outside production and is an error in production.
 * Error messages never include the value itself.
 */
export function resolveApiBaseUrl(value, { nodeEnv = 'development' } = {}) {
  const raw = typeof value === 'string' ? value.trim() : '';

  if (raw === '') {
    if (nodeEnv === 'production') throw new ApiConfigError('is required in production');
    return DEFAULT_API_BASE_URL;
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiConfigError('must be an absolute URL such as https://api.example.com/api/v1');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ApiConfigError('must use http or https');
  }
  if (url.username || url.password) {
    throw new ApiConfigError('must not contain credentials');
  }
  if (url.search || url.hash || raw.includes('?') || raw.includes('#')) {
    throw new ApiConfigError('must not contain a query or fragment');
  }

  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

/**
 * The configured API base URL. Read on call (not at import) so that
 * next.config.js can load the root .env first.
 */
export function getApiBaseUrl() {
  return resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL, { nodeEnv: process.env.NODE_ENV });
}
