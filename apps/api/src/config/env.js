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
  })
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    host: env.API_HOST,
    port: env.API_PORT,
    logLevel: env.LOG_LEVEL,
    corsOrigins: env.WEB_ORIGIN,
    databaseUrl: env.DATABASE_URL,
    auth: Object.freeze({ devActorId: env.DEV_AUTH_ACTOR_ID ?? null }),
  }));

const ENV_KEYS = ['NODE_ENV', 'API_HOST', 'API_PORT', 'LOG_LEVEL', 'WEB_ORIGIN', 'DATABASE_URL', 'DEV_AUTH_ACTOR_ID'];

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
