import path from 'node:path';

import { databaseUrlSchema, projectRootsSchema } from '@devpilot/api/shared';
import { z } from 'zod';

const envSchema = z.strictObject({
  DATABASE_URL: databaseUrlSchema,
  PROJECT_ROOTS: projectRootsSchema,
  // ADR-004: the owner's subscription serves the owner only, so the worker runs without sign-in or not at all.
  AUTH_ADAPTER: z.literal('local', { error: 'must be local: the worker runs in a local installation only (ADR-004)' }),
  CLAUDE_CODE_PATH: z
    .string()
    .trim()
    .refine((value) => path.isAbsolute(value) || !value.includes('/'), 'must be a command name or an absolute path')
    .default('claude'),
});

export class ConfigError extends Error {
  name = 'ConfigError';
}

/**
 * Reads the worker's settings. Only its own keys are read; empty strings count
 * as unset. Messages name the variable, never its value.
 */
export function loadConfig(source = process.env) {
  const picked = Object.fromEntries(Object.keys(envSchema.shape).flatMap((key) => (source[key] ? [[key, source[key]]] : [])));
  const result = envSchema.safeParse(picked);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    throw new ConfigError(`Invalid worker configuration:\n${lines.join('\n')}`);
  }
  return Object.freeze({
    databaseUrl: result.data.DATABASE_URL,
    projectRoots: Object.freeze(result.data.PROJECT_ROOTS),
    claudeCommand: result.data.CLAUDE_CODE_PATH,
  });
}
