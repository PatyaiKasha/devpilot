// `pnpm local:start`: runs PostgreSQL, the API and the web app as production
// builds until Ctrl+C. PostgreSQL keeps running afterwards (stop it with
// `<docker|podman> compose stop`).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, renameSync } from 'node:fs';
import path from 'node:path';

import { backUp, BACKUP_CHECK_MS, BACKUP_INTERVAL_MS } from './backups.js';
import { InstallError, installationEnv, loadSettings, ROOT, WEB_DIST_DIR, WEB_PORT, WEB_URL } from './config.js';
import { assertNotRunning, healthChecks, waitUntilHealthy } from './health.js';
import { hasCurrentMigrations } from './migrations.js';
import { startPostgres } from './postgres.js';
import { main } from './run.js';

const WEB_DIR = path.join(ROOT, 'apps/web');
/** Longer than the API's own shutdown limit (10 s). */
const STOP_TIMEOUT_MS = 12_000;

/** Opens an empty `<name>.log`, keeping the log of the previous run as `<name>.previous.log`. */
function openLog(logsDir, name) {
  const file = path.join(logsDir, `${name}.log`);
  try {
    renameSync(file, path.join(logsDir, `${name}.previous.log`));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error; // the first run has no log yet
  }
  return { file, fd: openSync(file, 'a', 0o600) };
}

function startProcess(name, args, { cwd, env, logsDir }) {
  const log = openLog(logsDir, name);
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', log.fd, log.fd] });
  closeSync(log.fd);
  const exited = new Promise((resolve) => {
    child.once('exit', resolve);
    child.once('error', resolve);
  });
  return { name, child, exited, logFile: log.file };
}

async function stopProcess({ child, exited }) {
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
  await exited;
  clearTimeout(timer);
}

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
  const env = installationEnv(settings);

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

  const processes = [
    startProcess('api', ['src/server.js'], { cwd: path.join(ROOT, 'apps/api'), env, logsDir }),
    startProcess(
      'web',
      ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(WEB_PORT)],
      { cwd: WEB_DIR, env, logsDir },
    ),
  ];
  const stopRequested = new Promise((resolve) => stopping.signal.addEventListener('abort', () => resolve(null)));
  const firstExit = Promise.race(processes.map((item) => item.exited.then(() => item)));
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
