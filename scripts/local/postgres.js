// PostgreSQL of the local installation: the container of compose.yaml, with a
// database of its own for real data (ADR-003).
import { chmodSync, closeSync, mkdirSync, openSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

import { CONTAINER_ENGINES, InstallError } from './config.js';
import { run as runCommand } from './run.js';

/** The first engine that works for this user. */
export function detectEngine(run = runCommand) {
  const engine = CONTAINER_ENGINES.find((name) => run(name, ['info'], { capture: true, allowFailure: true }).ok);
  if (!engine) throw new InstallError('Neither Docker nor Podman is running for this user. Start one and try again.');
  return engine;
}

/** Starts the container and waits until PostgreSQL accepts connections. */
export function startPostgres(engine, run = runCommand) {
  // `podman compose` talks to the user's Podman socket, which may not be active.
  if (engine === 'podman') {
    run('systemctl', ['--user', 'start', 'podman.socket'], { capture: true, allowFailure: true });
  }
  run(engine, ['compose', 'up', '-d', '--wait', 'postgres']);
}

/** Runs a PostgreSQL client program inside the container, so its version always matches. */
function inContainer(engine, args, options, run) {
  return run(engine, ['compose', 'exec', '-T', 'postgres', ...args], options);
}

/**
 * Whether a database exists. Names are safe in SQL: `parseSettings` allows only `[a-z0-9_]`.
 */
function databaseExists({ engine, database }, run) {
  const sql = `SELECT 1 FROM pg_database WHERE datname = '${database.name}'`;
  const found = inContainer(engine, ['psql', '-U', database.user, '-d', 'postgres', '-tAc', sql], { capture: true }, run);
  return found.stdout.trim() === '1';
}

/** Creates the database when it is missing. Returns true when it did. */
export function ensureDatabase(settings, run = runCommand) {
  if (databaseExists(settings, run)) return false;
  const { engine, database } = settings;
  inContainer(engine, ['createdb', '-U', database.user, database.name], {}, run);
  return true;
}

/** The names of the finished migrations of a database, or null when it or its migration table is missing. */
export function appliedMigrations({ engine, database }, databaseName, run = runCommand) {
  const sql = 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL';
  const args = ['psql', '-U', database.user, '-d', databaseName, '-tAc', sql];
  const result = inContainer(engine, args, { capture: true, allowFailure: true }, run);
  return result.ok ? result.stdout.split('\n').filter(Boolean) : null;
}

export function backupFileName(database, now = new Date()) {
  return `${database.name}-${now.toISOString().replaceAll(/[-:]|\.\d+/g, '')}.dump`;
}

/** Runs `pg_restore` in the container with the dump as its input. */
function pgRestore(engine, args, file, options, run) {
  const input = openSync(file, 'r');
  try {
    return inContainer(engine, ['pg_restore', ...args], { ...options, stdin: input }, run);
  } finally {
    closeSync(input);
  }
}

/** Throws unless PostgreSQL can read the table of contents of the dump. */
function assertReadableDump({ engine }, file, run) {
  if (!pgRestore(engine, ['--list'], file, { capture: true, allowFailure: true }, run).ok) {
    throw new InstallError(`${file} is not a readable PostgreSQL dump`);
  }
}

/**
 * Dumps the database (pg_dump custom format, for pg_restore) to a file only the
 * user can read. An unfinished dump is removed, so every `.dump` is complete.
 */
export function backupDatabase({ engine, database, backupsDir }, { run = runCommand, now } = {}) {
  mkdirSync(backupsDir, { recursive: true, mode: 0o700 });
  chmodSync(backupsDir, 0o700);
  const file = path.join(backupsDir, backupFileName(database, now));
  const partial = `${file}.partial`;
  const output = openSync(partial, 'w', 0o600);
  try {
    inContainer(engine, ['pg_dump', '-U', database.user, '-Fc', database.name], { stdout: output }, run);
    assertReadableDump({ engine }, partial, run);
    renameSync(partial, file);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  } finally {
    closeSync(output);
  }
  return file;
}

/**
 * Replaces the database with a dump. The dump is first restored into a new
 * database, and `prepare(name)` brings that one up to date; the current data is
 * then dumped, and one transaction swaps the names. A failure in any step
 * leaves the current database as it was.
 *
 * @returns {string | null} The dump of the replaced data; null when there was no database.
 */
export function restoreDatabase(settings, file, { run = runCommand, prepare, now } = {}) {
  const { engine, database } = settings;
  const restored = `${database.name}_restore`;
  const replaced = `${database.name}_replaced`;
  const drop = (name, options) =>
    inContainer(engine, ['dropdb', '-U', database.user, '--if-exists', name], { capture: true, ...options }, run);

  assertReadableDump(settings, file, run);
  drop(restored); // left over from an interrupted restore
  try {
    inContainer(engine, ['createdb', '-U', database.user, restored], {}, run);
    pgRestore(engine, ['-U', database.user, '--no-owner', '--exit-on-error', '-d', restored], file, {}, run);
    prepare(restored);

    const exists = databaseExists(settings, run);
    const previous = exists ? backupDatabase(settings, { run, now }) : null;
    if (exists) drop(replaced);
    // psql runs the statements of one -c in one transaction.
    const swap = [
      ...(exists ? [`ALTER DATABASE ${database.name} RENAME TO ${replaced}`] : []),
      `ALTER DATABASE ${restored} RENAME TO ${database.name}`,
    ].join('; ');
    inContainer(engine, ['psql', '-U', database.user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', swap], {}, run);
    // The restore is done; the next one drops what this may leave.
    if (exists) drop(replaced, { allowFailure: true });
    return previous;
  } catch (error) {
    drop(restored, { allowFailure: true });
    throw error;
  }
}
