// `pnpm local:install`: installs DevPilot on this computer, or updates it after
// `git pull`. Safe to repeat. The web app is built before the database is
// touched, so a failed build leaves the data as it was.
import { closeSync, constants, copyFileSync, openSync, readFileSync, writeSync } from 'node:fs';
import path from 'node:path';

import { backUp, BACKUP_INTERVAL_MS } from './backups.js';
import { ENV_FILE, ENV_TEMPLATE, installationEnv, loadSettings, ROOT, setEnvValue } from './config.js';
import { assertNotRunning } from './health.js';
import { applyMigrations } from './migrations.js';
import { backupDatabase, detectEngine, ensureDatabase, startPostgres } from './postgres.js';
import { main, run } from './run.js';

const step = (text) => console.log(`\n==> ${text}`);

/** Creates `.env.production` from the template; an existing file is never replaced. */
function createEnvFile() {
  try {
    copyFileSync(ENV_TEMPLATE, ENV_FILE, constants.COPYFILE_EXCL);
    console.log('Created .env.production');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

/** Records the engine in `.env.production`. The text only grows, so writing it over the old one is enough. */
function saveEngine(engine) {
  const file = openSync(ENV_FILE, 'r+');
  try {
    writeSync(file, setEnvValue(readFileSync(file, 'utf8'), 'CONTAINER_ENGINE', engine), 0);
  } finally {
    closeSync(file);
  }
}

await main(async () => {
  createEnvFile();
  let settings = loadSettings();
  await assertNotRunning(settings);
  if (!settings.engine) {
    saveEngine(detectEngine());
    settings = loadSettings();
  }
  const env = installationEnv(settings);

  step('Installing dependencies');
  // NODE_ENV=production would leave out packages, so this one runs in the plain environment.
  run('pnpm', ['install', '--frozen-lockfile']);

  step('Building the web app');
  run('pnpm', ['exec', 'next', 'build'], { cwd: path.join(ROOT, 'apps/web'), env });

  step(`Starting PostgreSQL (${settings.engine})`);
  startPostgres(settings.engine);
  if (ensureDatabase(settings)) {
    console.log(`Created the database ${settings.database.name}`);
  } else {
    step('Backing up the database');
    // Without a dump there is no way back, so here a failure stops the update.
    console.log(backupDatabase(settings));
    // An empty run of the schedule: only brings the external copy up to date.
    for (const warning of backUp(settings, { maxAgeMs: BACKUP_INTERVAL_MS }).warnings) console.warn(`WARNING: ${warning}`);
  }

  step('Applying migrations');
  applyMigrations(settings);

  console.log('\nDone. Start DevPilot with: pnpm local:start');
});
