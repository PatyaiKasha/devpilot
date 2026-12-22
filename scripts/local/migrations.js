// Prisma migrations of the local installation's database.
import { readdirSync } from 'node:fs';
import path from 'node:path';

import { InstallError, installationEnv, ROOT } from './config.js';
import { appliedMigrations } from './postgres.js';
import { run as runCommand } from './run.js';

const DATABASE_DIR = path.join(ROOT, 'packages/database');

/** Applies the committed migrations to a database: by default the one of the settings. */
export function applyMigrations(settings, databaseName = settings.database.name) {
  const url = new URL(settings.values.DATABASE_URL);
  url.pathname = `/${databaseName}`;
  const env = { ...installationEnv(settings), DATABASE_URL: url.href, DIRECT_URL: url.href };
  runCommand('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { cwd: DATABASE_DIR, env });
}

/**
 * True when the database exists and has exactly the migrations of this
 * checkout. `prisma migrate status` is not enough: it calls a database with
 * additional migrations, from a newer version, up to date.
 */
export function hasCurrentMigrations(settings, { databaseName = settings.database.name, run } = {}) {
  const committed = readdirSync(path.join(DATABASE_DIR, 'prisma/migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  const applied = appliedMigrations(settings, databaseName, run);
  return applied !== null && applied.sort().join('\n') === committed.join('\n');
}

/** Brings a restored database, still under its temporary name, to the version of this checkout. */
export function prepareRestoredDatabase(settings, databaseName, { run } = {}) {
  applyMigrations(settings, databaseName);
  if (!hasCurrentMigrations(settings, { databaseName, run })) {
    throw new InstallError('The dump comes from a newer version of DevPilot. Update first (git pull, pnpm local:install).');
  }
}
