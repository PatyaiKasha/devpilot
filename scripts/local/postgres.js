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
 * Creates the database when it is missing. Returns true when it did.
 * Names are safe in SQL: `parseSettings` allows only `[a-z0-9_]`.
 */
export function ensureDatabase({ engine, database }, run = runCommand) {
  const sql = `SELECT 1 FROM pg_database WHERE datname = '${database.name}'`;
  const found = inContainer(engine, ['psql', '-U', database.user, '-d', 'postgres', '-tAc', sql], { capture: true }, run);
  if (found.stdout.trim() === '1') return false;
  inContainer(engine, ['createdb', '-U', database.user, database.name], {}, run);
  return true;
}

export function backupFileName(database, now = new Date()) {
  return `${database.name}-${now.toISOString().replaceAll(/[-:]|\.\d+/g, '')}.dump`;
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
    renameSync(partial, file);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  } finally {
    closeSync(output);
  }
  return file;
}
