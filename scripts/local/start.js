// `pnpm local:start`: runs PostgreSQL, the API, the web app and the
// worker until Ctrl+C. PostgreSQL keeps running afterwards (stop it with
// `<docker|podman> compose stop`).
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { backUp, BACKUP_CHECK_MS, BACKUP_INTERVAL_MS } from './backups.js';
import { InstallError, installationEnv, loadSettings, ROOT, WEB_DIST_DIR, WEB_URL } from './config.js';
import { assertNotRunning, healthChecks, waitUntilHealthy } from './health.js';
import { hasCurrentMigrations } from './migrations.js';
import { startPostgres } from './postgres.js';
import { installationProcesses, startProcess, stopProcess, watchProcesses } from './processes.js';
import { main } from './run.js';

const WEB_DIR = path.join(ROOT, 'apps/web');

/** Backs up and prints the result. The hourly checks repeat a warning only when it changes. */
function createBackupReporter(settings) {
  let lastWarnings = '';
  return (options) => {
    const { file, warnings } = backUp(settings, options);
    if (file) console.log(`Backup: ${file}`);
    const text = warnings.join('\n');
    if (text && text !== lastWarnings) console.warn(`\nWARNING: ${text}`);
    lastWarnings = text;
  };
}

await main(async () => {
  const settings = loadSettings();
  if (!settings.engine || !existsSync(path.join(WEB_DIR, WEB_DIST_DIR, 'BUILD_ID'))) {
    throw new InstallError('DevPilot is not installed completely. Run: pnpm local:install');
  }
  await assertNotRunning(settings);

  startPostgres(settings.engine);
  if (!hasCurrentMigrations(settings)) {
    throw new InstallError('The database is missing or does not match this version. Run: pnpm local:install');
  }

  const backUpAndReport = createBackupReporter(settings);
  backUpAndReport();

  mkdirSync(settings.logsDir, { recursive: true, mode: 0o700 });
  const { logsDir } = settings;
  const stopping = new AbortController();
  // `on`, not `once`: Ctrl+C may arrive twice, from the terminal and from pnpm.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stopping.abort());

  const processes = installationProcesses().map((spec) => startProcess(spec, { env: installationEnv(settings, { forApi: spec.name === 'api' }), logsDir }));
  if (!processes.some(({ name }) => name === 'worker')) {
    console.warn('\nWARNING: Agents cannot run on this computer: the worker needs Linux.');
  }
  const stopRequested = new Promise((resolve) => stopping.signal.addEventListener('abort', () => resolve(null)));
  const firstExit = watchProcesses(processes, ({ name, logFile }) => {
    if (stopping.signal.aborted) return;
    console.warn(`\nWARNING: The ${name} stopped, so queued agent executions wait. Restart DevPilot to start it again. See ${logFile}`);
  });
  const ended = Promise.race([stopRequested, firstExit]);

  // A check every hour rather than one 24-hour timer, which would stand still while the computer sleeps.
  const backupTimer = setInterval(() => backUpAndReport({ maxAgeMs: BACKUP_INTERVAL_MS }), BACKUP_CHECK_MS);

  let failure = null;
  try {
    const ready = waitUntilHealthy(healthChecks(settings), { signal: stopping.signal }).then(() => 'ready');
    // A stop or an exit while waiting ends the wait; its result is handled below.
    ready.catch(() => {});
    if ((await Promise.race([ready, ended])) === 'ready' && !stopping.signal.aborted) {
      console.log(`\nDevPilot is running at ${WEB_URL}\nLogs: ${logsDir}\nStop it with Ctrl+C.`);
    }
    const exited = await ended;
    if (exited && !stopping.signal.aborted) {
      failure = new InstallError(`The ${exited.name} process stopped unexpectedly. See ${exited.logFile}`);
    }
  } catch (error) {
    failure = error instanceof InstallError ? new InstallError(`${error.message} See the logs in ${logsDir}`) : error;
  }

  clearInterval(backupTimer);
  stopping.abort();
  console.log('\nStopping DevPilot…');
  await Promise.all(processes.map((item) => stopProcess(item)));
  if (failure) throw failure;
  console.log(`Stopped. PostgreSQL keeps running; stop it with: ${settings.engine} compose stop`);
});
