// `pnpm local:install`: installs DevPilot on this computer, or updates it after
// `git pull`. Safe to repeat. The web app is built before the database is
// touched, so a failed build leaves the data as it was.
import { copyFileSync, constants, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { ENV_FILE, ENV_TEMPLATE, installationEnv, loadSettings, ROOT, setEnvValue } from './config.js';
import { assertNotRunning } from './health.js';
import { backupDatabase, detectEngine, ensureDatabase, startPostgres } from './postgres.js';
import { main, run } from './run.js';

const step = (text) => console.log(`\n==> ${text}`);

await main(async () => {
  if (!existsSync(ENV_FILE)) {
    copyFileSync(ENV_TEMPLATE, ENV_FILE, constants.COPYFILE_EXCL);
    console.log('Created .env.production');
  }
  let settings = loadSettings();
  await assertNotRunning(settings);
  if (!settings.engine) {
    writeFileSync(ENV_FILE, setEnvValue(readFileSync(ENV_FILE, 'utf8'), 'CONTAINER_ENGINE', detectEngine()));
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
    console.log(backupDatabase(settings));
  }

  step('Applying migrations');
  run('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { cwd: path.join(ROOT, 'packages/database'), env });

  console.log('\nDone. Start DevPilot with: pnpm local:start');
});
