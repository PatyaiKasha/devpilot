import { isIP } from 'node:net';
import path from 'node:path';

import { z } from 'zod';

import { UUID_PATTERN } from '../common/ids.js';
import { isLoopbackOrigin } from '../common/loopback.js';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

/** One browser origin: scheme + host (+ port), no path, query or trailing slash. */
const originSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
    } catch {
      return false;
    }
  }, 'must be an origin such as https://app.example.com (no path or trailing slash)');

/** Comma-separated list of origins; empty means no cross-origin browser access. */
const originListSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(originSchema));

/** Address ranges Fastify's `trustProxy` knows by name. */
const PROXY_RANGE_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);

/** An IP address, a CIDR range (never `/0`, which would trust everyone) or a range name. */
function isProxyAddress(value) {
  if (PROXY_RANGE_NAMES.has(value)) return true;
  const [address, prefix, ...rest] = value.split('/');
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return /^\d{1,3}$/.test(prefix) && Number(prefix) >= 1 && Number(prefix) <= (version === 4 ? 32 : 128);
}

/** Comma-separated proxies whose `X-Forwarded-For` is believed; empty means none. */
const trustedProxiesSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(
    z.array(
      z.string().refine(isProxyAddress, 'must list IP addresses, CIDR ranges, loopback, linklocal or uniquelocal'),
    ),
  );

/**
 * Comma-separated folders that projects may be in (`localPath`, ADR-005);
 * empty allows none. The root of the file system would allow everything.
 */
export const projectRootsSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(
    z.array(
      z
        .string()
        .refine(
          (value) => path.isAbsolute(value) && path.resolve(value) !== path.parse(value).root,
          'must list absolute paths, and never the root of the file system',
        ),
    ),
  );

/** Requests per client IP and minute. */
const rateLimitSchema = z.coerce.number().int().min(1).max(1_000_000);

export const AUTH_ADAPTERS = ['dev', 'local', 'supabase'];

/**
 * The token issuer (`iss`), such as https://<project>.supabase.co/auth/v1.
 * An http(s) URL without credentials, query or fragment; a trailing slash is
 * kept out because tokens carry the issuer without one.
 */
const issuerSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        !value.endsWith('/')
      );
    } catch {
      return false;
    }
  }, 'must be an http(s) URL without a trailing slash, such as https://project.supabase.co/auth/v1');

export const databaseUrlSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      return ['postgres:', 'postgresql:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, 'must be a postgresql:// connection URL');

const envSchema = z
  .strictObject({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().trim().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(0).max(65_535).default(4000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    WEB_ORIGIN: originListSchema,
    TRUST_PROXY: trustedProxiesSchema,
    RATE_LIMIT_MAX: rateLimitSchema.default(300),
    RATE_LIMIT_SEARCH_MAX: rateLimitSchema.default(120),
    PROJECT_ROOTS: projectRootsSchema,
    DATABASE_URL: databaseUrlSchema,
    DEV_AUTH_ACTOR_ID: z
      .string()
      .trim()
      .regex(UUID_PATTERN, 'must be a UUID such as 00000000-0000-4000-8000-000000000001')
      .optional(),
    AUTH_ADAPTER: z.enum(AUTH_ADAPTERS).optional(),
    AUTH_ISSUER_URL: issuerSchema.optional(),
    AUTH_AUDIENCE: z.string().trim().min(1).optional(),
    // Not `GITHUB_TOKEN`: that name is common in shells and CI, for tokens with wider rights (ADR-006).
    DEVPILOT_GITHUB_TOKEN: z
      .string()
      .trim()
      .regex(/^[\w-]+$/, 'must be a GitHub token')
      .optional(),
    // Jira (ADR-007). Each may be missing: the import then names it, and the rest of the API works.
    DEVPILOT_JIRA_SITE: z
      .string()
      .trim()
      .regex(/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net$/, 'must be the address of a Jira Cloud site such as https://example.atlassian.net')
      .optional(),
    DEVPILOT_JIRA_CLOUD_ID: z.string().trim().regex(UUID_PATTERN, 'must be the cloud ID of the site (a UUID)').optional(),
    DEVPILOT_JIRA_EMAIL: z.string().trim().regex(/^[^\s:@]+@[^\s:@]+$/, 'must be the email of an Atlassian account').optional(),
    DEVPILOT_JIRA_TOKEN: z.string().trim().regex(/^[\x21-\x7E]+$/, 'must be an Atlassian API token').optional(),
  })
  .refine(
    (env) => env.NODE_ENV !== 'production' || env.WEB_ORIGIN.every((origin) => origin.startsWith('https:') || isLoopbackOrigin(origin)),
    { path: ['WEB_ORIGIN'], message: 'must use https in production, except for loopback origins' },
  )
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    host: env.API_HOST,
    port: env.API_PORT,
    logLevel: env.LOG_LEVEL,
    corsOrigins: env.WEB_ORIGIN,
    trustedProxies: env.TRUST_PROXY,
    rateLimit: Object.freeze({ max: env.RATE_LIMIT_MAX, searchMax: env.RATE_LIMIT_SEARCH_MAX }),
    projectRoots: Object.freeze(env.PROJECT_ROOTS),
    databaseUrl: env.DATABASE_URL,
    gitHubToken: env.DEVPILOT_GITHUB_TOKEN ?? null,
    jira: Object.freeze({
      site: env.DEVPILOT_JIRA_SITE ?? null,
      cloudId: env.DEVPILOT_JIRA_CLOUD_ID ?? null,
      email: env.DEVPILOT_JIRA_EMAIL ?? null,
      token: env.DEVPILOT_JIRA_TOKEN ?? null,
    }),
    auth: Object.freeze({
      // Production defaults to the Supabase adapter (ADR-002); `local` is only ever chosen explicitly (ADR-003).
      adapter: env.AUTH_ADAPTER ?? (env.NODE_ENV === 'production' ? 'supabase' : 'dev'),
      devActorId: env.DEV_AUTH_ACTOR_ID ?? null,
      issuer: env.AUTH_ISSUER_URL ?? null,
      audience: env.AUTH_AUDIENCE ?? null,
    }),
  }));

const ENV_KEYS = [
  'NODE_ENV',
  'API_HOST',
  'API_PORT',
  'LOG_LEVEL',
  'WEB_ORIGIN',
  'TRUST_PROXY',
  'RATE_LIMIT_MAX',
  'RATE_LIMIT_SEARCH_MAX',
  'PROJECT_ROOTS',
  'DATABASE_URL',
  'DEV_AUTH_ACTOR_ID',
  'AUTH_ADAPTER',
  'AUTH_ISSUER_URL',
  'AUTH_AUDIENCE',
  'DEVPILOT_GITHUB_TOKEN',
  'DEVPILOT_JIRA_SITE',
  'DEVPILOT_JIRA_CLOUD_ID',
  'DEVPILOT_JIRA_EMAIL',
  'DEVPILOT_JIRA_TOKEN',
];

export class ConfigError extends Error {
  constructor(issues) {
    super(`Invalid API configuration:\n${issues.map((line) => `  - ${line}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/**
 * Reads and validates the API configuration from environment variables.
 * Only the keys the API owns are read; empty strings count as unset.
 * Throws `ConfigError` (listing variable names, never their values) on invalid input.
 */
export function loadConfig(source = process.env) {
  const picked = {};
  for (const key of ENV_KEYS) {
    const value = source[key];
    if (value !== undefined && value !== '') picked[key] = value;
  }

  const result = envSchema.safeParse(picked);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return Object.freeze(result.data);
}
