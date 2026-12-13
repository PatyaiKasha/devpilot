// Test-database helpers, exported as `@devpilot/database/testing`.
// Never import this from application code.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

/** URL of the database tests run against: TEST_DATABASE_URL, else DATABASE_URL. */
export function getTestDatabaseUrl(env = process.env) {
  return env.TEST_DATABASE_URL || env.DATABASE_URL || undefined;
}

/**
 * Refuses any URL whose database name does not end in `_test`, so a reset
 * can never wipe a development or production database by mistake.
 */
export function assertTestDatabaseUrl(connectionString) {
  let databaseName;
  try {
    databaseName = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  } catch {
    throw new Error('Test database URL is missing or not a valid URL');
  }
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to use database "${databaseName}" for tests: its name must end in "_test"`,
    );
  }
  return databaseName;
}

/** Runs the Prisma CLI from this package against the given database. */
export function runPrisma(args, connectionString) {
  const result = spawnSync(process.execPath, [prismaCli, ...args], {
    cwd: packageDir,
    // DIRECT_URL is set too, so prisma.config.js cannot pick another database.
    env: { ...process.env, DATABASE_URL: connectionString, DIRECT_URL: connectionString },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`prisma ${args.join(' ')} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

/**
 * Drops everything in the `public` schema of a `_test` database and applies
 * all committed migrations, giving each test run a clean, current schema.
 */
export async function resetTestDatabase(connectionString = getTestDatabaseUrl()) {
  assertTestDatabaseUrl(connectionString);
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
  runPrisma(['migrate', 'deploy'], connectionString);
}
