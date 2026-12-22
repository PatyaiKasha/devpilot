// Backups of the local installation (ADR-003, docs/05-LOCAL_INSTALLATION.md):
// which dumps to keep, and the copy on an external disk.
import { closeSync, copyFileSync, fsyncSync, openSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

import { InstallError } from './config.js';
import { backupDatabase } from './postgres.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

export const BACKUP_INTERVAL_MS = DAY_MS;
/** How often a running DevPilot looks whether a dump is due or the external disk is back. */
export const BACKUP_CHECK_MS = HOUR_MS;
export const RETENTION = Object.freeze({ keepAllMs: 2 * DAY_MS, days: 7, weeks: 4 });

/** The time in the name of a dump of `databaseName` (see `backupFileName`), or null for any other file. */
export function dumpTime(databaseName, fileName) {
  const prefix = `${databaseName}-`;
  if (!fileName.startsWith(prefix)) return null;
  const match = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.dump$/.exec(fileName.slice(prefix.length));
  if (!match) return null;
  const [, year, month, day, hours, minutes, seconds] = match;
  const time = Date.parse(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}Z`);
  return Number.isNaN(time) ? null : time;
}

/** The complete dumps of a folder, newest first. A missing folder has none. */
export function listDumps(dir, databaseName) {
  let names;
  try {
    names = readdirSync(dir);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return names
    .map((name) => ({ name, time: dumpTime(databaseName, name) }))
    .filter(({ time }) => time !== null)
    .sort((a, b) => b.time - a.time);
}

/**
 * The names to keep: every dump of the last 48 hours (so the one made before a
 * restore or an update outlives the next starts), the newest dump of each of
 * the last 7 days that have one, and of each of the last 4 such weeks (UTC,
 * from Monday). Days without a dump do not count, so a long break deletes nothing.
 */
export function dumpsToKeep(dumps, now = Date.now()) {
  const newestFirst = [...dumps].sort((a, b) => b.time - a.time);
  const keep = new Set(newestFirst.filter(({ time }) => now - time < RETENTION.keepAllMs).map(({ name }) => name));
  const keepNewestPer = (periodOf, count) => {
    const seen = new Set();
    for (const { name, time } of newestFirst) {
      const period = periodOf(time);
      if (seen.has(period)) continue;
      if (seen.size === count) break;
      seen.add(period);
      keep.add(name);
    }
  };
  keepNewestPer((time) => Math.floor(time / DAY_MS), RETENTION.days);
  // 1 January 1970 was a Thursday: three days later the weeks start on Monday.
  keepNewestPer((time) => Math.floor((time + 3 * DAY_MS) / WEEK_MS), RETENTION.weeks);
  return keep;
}

/** Deletes the dumps outside `keep`, and unfinished files. Files that are not dumps of this database stay. */
function prune(dir, databaseName, keep) {
  for (const name of readdirSync(dir)) {
    const dumpName = name.endsWith('.partial') ? name.slice(0, -'.partial'.length) : name;
    if (dumpTime(databaseName, dumpName) === null) continue;
    if (name !== dumpName || !keep.has(name)) rmSync(path.join(dir, name), { force: true });
  }
}

/** Copies a file so that the final name appears only when all of it is on the disk. */
function copyDurably(source, target) {
  const partial = `${target}.partial`;
  try {
    copyFileSync(source, partial);
    const file = openSync(partial, 'r+');
    try {
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

/**
 * Brings the copy folder up to date: copies the dumps it lacks, those made
 * while the disk was away included, and applies the same retention there.
 *
 * The folder must exist and be on another file system: an unmounted disk
 * leaves no folder, or an empty one on this computer's own disk, and a copy
 * there would only look like a backup.
 */
export function copyDumps({ database, backupsDir, copyDir }, { now, deviceOf = (dir) => statSync(dir).dev } = {}) {
  let device;
  try {
    device = deviceOf(copyDir);
  } catch (error) {
    throw new InstallError(`the folder ${copyDir} is not available (${error.code}). Is the disk connected?`);
  }
  if (device === deviceOf(backupsDir)) {
    throw new InstallError(`${copyDir} is on the same disk as the backups. Is the external disk mounted?`);
  }
  const local = listDumps(backupsDir, database.name);
  const copied = new Set(listDumps(copyDir, database.name).map(({ name }) => name));
  const all = new Map([...listDumps(copyDir, database.name), ...local].map((dump) => [dump.name, dump]));
  const keep = dumpsToKeep([...all.values()], now);
  for (const { name } of local) {
    if (keep.has(name) && !copied.has(name)) copyDurably(path.join(backupsDir, name), path.join(copyDir, name));
  }
  prune(copyDir, database.name, keep);
}

/**
 * Makes a dump if the last one is older than `maxAgeMs`, applies the
 * retention, and updates the external copy. Never throws: a backup problem
 * must not keep the user from their data, so it comes back as a warning.
 *
 * @returns {{ file: string | null, warnings: string[] }}
 */
export function backUp(settings, { maxAgeMs = 0, now = new Date(), run, deviceOf } = {}) {
  const { database, backupsDir, copyDir } = settings;
  const warnings = [];
  let file = null;
  try {
    const [last] = listDumps(backupsDir, database.name);
    if (!last || now.getTime() - last.time >= maxAgeMs) {
      file = backupDatabase(settings, { run, now });
      prune(backupsDir, database.name, dumpsToKeep(listDumps(backupsDir, database.name), now.getTime()));
    }
  } catch (error) {
    warnings.push(`The backup failed: ${error.message}`);
  }
  if (!copyDir) {
    warnings.push('There is no backup outside this computer. Set BACKUP_COPY_DIR in .env.production.');
  } else {
    try {
      copyDumps(settings, { now: now.getTime(), deviceOf });
    } catch (error) {
      warnings.push(`The backup was not copied to the external disk: ${error.message}`);
    }
  }
  return { file, warnings };
}
