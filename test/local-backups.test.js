// Backups of the local installation (scripts/local/): retention, the copy on
// an external disk, and a restore against a real PostgreSQL.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { backUp, copyDumps, dumpsToKeep, dumpTime, listDumps } from '../scripts/local/backups.js';
import { ENV_TEMPLATE, InstallError } from '../scripts/local/config.js';
import { hasCurrentMigrations, prepareRestoredDatabase } from '../scripts/local/migrations.js';
import { backupDatabase, backupFileName, restoreDatabase } from '../scripts/local/postgres.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-22T10:00:00Z'); // a Tuesday
const database = { name: 'devpilot_production', user: 'devpilot' };
const nameAt = (time) => backupFileName(database, new Date(time));
const dumpAt = (time) => ({ name: nameAt(time), time: new Date(time).getTime() });

let dir;
beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'devpilot-backups-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('dump names', () => {
  it('carry the time, and only names of this database count', () => {
    expect(dumpTime(database.name, nameAt(NOW))).toBe(NOW.getTime());
    for (const name of [
      'notes.txt',
      'devpilot_production.dump',
      `${nameAt(NOW)}.partial`,
      nameAt(NOW).replace('production', 'other'),
      'devpilot_production-20261399T100000Z.dump',
    ]) {
      expect(dumpTime(database.name, name)).toBeNull();
    }
  });
});

describe('retention', () => {
  const kept = (times, now = NOW.getTime()) => [...dumpsToKeep(times.map(dumpAt), now)].sort().reverse();

  it('keeps every dump of the last 48 hours', () => {
    const times = [1, 2, 3, 30, 31, 47].map((hours) => NOW.getTime() - hours * HOUR);
    expect(kept(times)).toEqual(times.map(nameAt));
  });

  it('keeps the newest dump of 7 days and of 4 weeks', () => {
    // Two dumps a day, at 08:00 and 09:00, for 60 days.
    const times = Array.from({ length: 60 }, (_, i) => [NOW.getTime() - i * DAY - HOUR, NOW.getTime() - i * DAY - 2 * HOUR]).flat();
    expect(kept(times)).toEqual(
      [
        '2026-12-22T09:00Z', '2026-12-22T08:00Z', '2026-12-21T09:00Z', '2026-12-21T08:00Z', // 48 hours
        '2026-12-20T09:00Z', '2026-12-19T09:00Z', '2026-12-18T09:00Z', '2026-12-17T09:00Z', '2026-12-16T09:00Z', // days
        '2026-12-13T09:00Z', '2026-12-06T09:00Z', // Sundays: the ends of the weeks before
      ].map(nameAt),
    );
  });

  it('deletes nothing because of a long break', () => {
    const times = [0, 1, 2].map((days) => NOW.getTime() - days * DAY);
    expect(kept(times, NOW.getTime() + 365 * DAY)).toEqual(times.map(nameAt));
  });
});

/** A `run` that answers every command and writes a dump when asked for one. */
const fakeRun = (command, args, { stdout } = {}) => {
  if (args.includes('pg_dump')) writeSync(stdout, 'dump');
  return { ok: true, stdout: '' };
};

describe('external copy', () => {
  let settings;
  const otherDisk = (folder) => (folder === settings.copyDir ? 2 : 1);
  const write = (folder, time) => writeFileSync(path.join(folder, nameAt(time)), String(time));

  beforeEach(() => {
    settings = { engine: 'podman', database, backupsDir: path.join(dir, 'local'), copyDir: path.join(dir, 'disk') };
    mkdirSync(settings.backupsDir);
    mkdirSync(settings.copyDir);
  });

  it('catches up on dumps made while the disk was away, and applies the retention there', () => {
    const [today, yesterday] = [NOW.getTime() - HOUR, NOW.getTime() - DAY];
    write(settings.backupsDir, today);
    write(settings.backupsDir, yesterday);
    const old = Array.from({ length: 40 }, (_, i) => NOW.getTime() - (i + 3) * DAY);
    for (const time of old) write(settings.copyDir, time);
    writeFileSync(path.join(settings.copyDir, 'photo.jpg'), '');
    writeFileSync(path.join(settings.copyDir, `${nameAt(yesterday)}.partial`), 'half');

    copyDumps(settings, { now: NOW.getTime(), deviceOf: otherDisk });

    const expected = dumpsToKeep([today, yesterday, ...old].map(dumpAt), NOW.getTime());
    expect(new Set(readdirSync(settings.copyDir))).toEqual(new Set([...expected, 'photo.jpg']));
    expect(readFileSync(path.join(settings.copyDir, nameAt(today)), 'utf8')).toBe(String(today));
    expect(listDumps(settings.backupsDir, database.name)).toHaveLength(2);
  });

  it('refuses a missing folder, without creating it, and one on the same disk', () => {
    write(settings.backupsDir, NOW);
    expect(() => copyDumps(settings, { now: NOW.getTime() })).toThrow(/same disk/);
    expect(readdirSync(settings.copyDir)).toEqual([]);
    rmSync(settings.copyDir, { recursive: true });
    expect(() => copyDumps(settings, { now: NOW.getTime() })).toThrow(/not available/);
    expect(existsSync(settings.copyDir)).toBe(false);
  });

  it('backUp dumps when one is due, and copies in any case', () => {
    write(settings.backupsDir, NOW.getTime() - 23 * HOUR);
    const options = { run: fakeRun, now: NOW, deviceOf: otherDisk };
    expect(backUp(settings, { ...options, maxAgeMs: DAY })).toEqual({ file: null, warnings: [] });
    expect(readdirSync(settings.copyDir)).toHaveLength(1);
    expect(backUp(settings, options)).toEqual({ file: path.join(settings.backupsDir, nameAt(NOW)), warnings: [] });
    expect(readdirSync(settings.copyDir)).toHaveLength(2);
  });

  it('backUp warns instead of failing', () => {
    rmSync(settings.copyDir, { recursive: true });
    const away = backUp(settings, { run: fakeRun, now: NOW });
    expect(away.file).not.toBeNull();
    expect(away.warnings).toEqual([expect.stringMatching(/not copied.*not available/)]);

    expect(backUp({ ...settings, copyDir: null }, { run: fakeRun, now: NOW }).warnings).toEqual([
      expect.stringMatching(/BACKUP_COPY_DIR/),
    ]);

    const broken = () => {
      throw new InstallError('pg_dump failed');
    };
    const before = readdirSync(settings.backupsDir);
    expect(backUp({ ...settings, copyDir: null }, { run: broken, now: new Date(NOW.getTime() + 90 * DAY) })).toMatchObject({
      file: null,
      warnings: ['The backup failed: pg_dump failed', expect.anything()],
    });
    expect(readdirSync(settings.backupsDir)).toEqual(before);
  });
});

/** The running container that DATABASE_URL points at: a CI service or the one of compose.yaml. */
function findPostgresContainer() {
  for (const engine of ['docker', 'podman']) {
    const result = spawnSync(engine, ['ps', '--filter', 'ancestor=postgres:17', '--format', '{{.ID}} {{.Ports}}'], { encoding: 'utf8' });
    const line = result.status === 0 && result.stdout.split('\n').find((text) => text.includes(':5432->5432'));
    if (line) return { engine, id: line.split(' ')[0] };
  }
  return null;
}
const container = findPostgresContainer();
if (!container && process.env.CI) throw new Error('The restore tests need the PostgreSQL container');

describe.skipIf(!container)('restore into a real PostgreSQL', () => {
  const name = `devpilot_restore_check_${process.pid}`;
  let settings;

  /** Runs `<engine> compose exec -T postgres …` in the found container instead. */
  const run = (_engine, args, { stdin, stdout, allowFailure } = {}) => {
    const result = spawnSync(container.engine, ['exec', '-i', container.id, ...args.slice(4)], {
      encoding: 'utf8',
      stdio: [stdin ?? 'ignore', stdout ?? 'pipe', 'pipe'],
    });
    if (result.status !== 0 && !allowFailure) throw new InstallError(result.stderr);
    return { ok: result.status === 0, stdout: result.stdout ?? '' };
  };
  const inPostgres = (...args) => run('', ['', '', '', '', ...args]).stdout.trim();
  const sql = (text, db = name) => inPostgres('psql', '-U', 'devpilot', '-d', db, '-v', 'ON_ERROR_STOP=1', '-tAc', text);
  const databases = () => sql(`SELECT datname FROM pg_database WHERE datname LIKE '${name}%' ORDER BY 1`, 'postgres');
  const titles = () => sql('SELECT title FROM knowledge_documents ORDER BY 1');
  const addDocument = (title) =>
    sql(
      'INSERT INTO knowledge_documents (id, owner_id, title, category, content, tags, updated_at) ' +
        `VALUES (gen_random_uuid(), gen_random_uuid(), '${title}', 'other', 'Текст ✓', '{}', now())`,
    );
  const prepare = (databaseName) => prepareRestoredDatabase(settings, databaseName, { run });

  beforeAll(() => {
    const values = parseEnv(readFileSync(ENV_TEMPLATE, 'utf8'));
    settings = {
      values: { ...values, DATABASE_URL: `postgresql://devpilot:devpilot@127.0.0.1:5432/${name}` },
      engine: container.engine,
      database: { name, user: 'devpilot' },
    };
    inPostgres('createdb', '-U', 'devpilot', name);
    prepare(name);
  }, 60_000);

  afterAll(() => {
    for (const suffix of ['', '_restore', '_replaced']) inPostgres('dropdb', '-U', 'devpilot', '--if-exists', `${name}${suffix}`);
  });

  it('brings the data back, and the replaced data can be restored too', () => {
    const target = { ...settings, backupsDir: path.join(dir, 'backups') };
    sql('DELETE FROM knowledge_documents');
    addDocument('Before');
    const dump = backupDatabase(target, { run, now: new Date('2026-12-01T00:00:00Z') });
    sql('DELETE FROM knowledge_documents');
    addDocument('After');

    const previous = restoreDatabase(target, dump, { run, prepare });
    expect(titles()).toBe('Before');
    expect(sql('SELECT content FROM knowledge_documents')).toBe('Текст ✓');
    expect(databases()).toBe(name);

    // The same version again: there is nothing to migrate.
    restoreDatabase(target, previous, { run, prepare: () => {} });
    expect(titles()).toBe('After');
  }, 60_000);

  it('leaves the data as it was when the dump is damaged or its version is unknown', () => {
    const target = { ...settings, backupsDir: path.join(dir, 'backups') };
    sql('DELETE FROM knowledge_documents');
    addDocument('Current');
    const dump = backupDatabase(target, { run, now: new Date('2026-12-01T00:00:00Z') });

    const notADump = path.join(dir, 'notes.dump');
    writeFileSync(notADump, 'hello');
    expect(() => restoreDatabase(target, notADump, { run, prepare })).toThrow(/not a readable/);

    const damaged = path.join(dir, 'damaged.dump');
    const content = readFileSync(dump);
    writeFileSync(damaged, content.subarray(0, Math.floor(content.length * 0.9)));
    expect(() => restoreDatabase(target, damaged, { run, prepare })).toThrow(InstallError);

    sql(
      'INSERT INTO _prisma_migrations (id, checksum, migration_name, finished_at, applied_steps_count) ' +
        "VALUES ('future', 'x', '29990101000000_future', now(), 1)",
    );
    const newer = backupDatabase(target, { run, now: new Date('2026-12-02T00:00:00Z') });
    // `pnpm local:start` makes the same check.
    expect(hasCurrentMigrations(settings, { run })).toBe(false);
    sql("DELETE FROM _prisma_migrations WHERE id = 'future'");
    expect(hasCurrentMigrations(settings, { run })).toBe(true);
    expect(hasCurrentMigrations(settings, { databaseName: `${name}_missing`, run })).toBe(false);
    expect(() => restoreDatabase(target, newer, { run, prepare })).toThrow(/newer version/);

    expect(titles()).toBe('Current');
    expect(databases()).toBe(name);
  }, 60_000);
});
