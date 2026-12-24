// `pnpm local:status`: health of the local installation. Exit code 1 when
// the API or the web app does not answer; the worker is only reported.
import { listDumps } from './backups.js';
import { loadSettings, WEB_URL } from './config.js';
import { healthChecks, isHealthy, workerState } from './health.js';
import { main } from './run.js';

/** When the newest dump of a folder was made. The external disk may be away. */
function lastDump(dir, databaseName) {
  const [last] = listDumps(dir, databaseName);
  return last ? `last ${new Date(last.time).toLocaleString()}` : 'none found';
}

await main(async () => {
  const settings = loadSettings();
  const results = await Promise.all(
    healthChecks(settings).map(async ({ name, url }) => ({ name, ok: await isHealthy(url) })),
  );
  for (const { name, ok } of results) console.log(`${ok ? '✓' : '✗'} ${name}: ${ok ? 'running' : 'not responding'}`);
  const worker = await workerState(settings);
  const workerNote = { running: '', 'not running': ' (agent runs stay in the queue)', unknown: ' (the API did not say)' }[worker];
  console.log(`${worker === 'running' ? '✓' : '!'} Worker: ${worker}${workerNote}`);
  console.log(`Address: ${WEB_URL}\nLogs: ${settings.logsDir}`);
  const { backupsDir, copyDir, database } = settings;
  console.log(`Backups: ${backupsDir} (${lastDump(backupsDir, database.name)})`);
  console.log(`External copy: ${copyDir ? `${copyDir} (${lastDump(copyDir, database.name)})` : 'not set (BACKUP_COPY_DIR)'}`);
  if (results.some(({ ok }) => !ok)) process.exitCode = 1;
});
