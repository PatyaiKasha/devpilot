import { z } from 'zod';

import { UUID_PATTERN } from '../common/ids.js';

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

export const AUTH_ADAPTERS = ['dev', 'supabase'];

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

const envSchema = z
  .strictObject({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().trim().min(1).default('0.0.0.0'),
    API_PORT: z.coerce.number().int().min(0).max(65_535).default(4000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    WEB_ORIGIN: originListSchema,
    DATABASE_URL: z
      .string()
      .trim()
      .refine((value) => {
        try {
          return ['postgres:', 'postgresql:'].includes(new URL(value).protocol);
        } catch {
          return false;
        }
      }, 'must be a postgresql:// connection URL'),
    DEV_AUTH_ACTOR_ID: z
      .string()
      .trim()
      .regex(UUID_PATTERN, 'must be a UUID such as 00000000-0000-4000-8000-000000000001')
      .optional(),
    AUTH_ADAPTER: z.enum(AUTH_ADAPTERS).optional(),
    AUTH_ISSUER_URL: issuerSchema.optional(),
    AUTH_AUDIENCE: z.string().trim().min(1).optional(),
  })
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    host: env.API_HOST,
    port: env.API_PORT,
    logLevel: env.LOG_LEVEL,
    corsOrigins: env.WEB_ORIGIN,
    databaseUrl: env.DATABASE_URL,
    auth: Object.freeze({
      // Production always uses the Supabase adapter (ADR-002); elsewhere the dev one unless chosen.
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
  'DATABASE_URL',
  'DEV_AUTH_ACTOR_ID',
  'AUTH_ADAPTER',
  'AUTH_ISSUER_URL',
  'AUTH_AUDIENCE',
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
