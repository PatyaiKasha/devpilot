// `pnpm local:status`: health of the local installation. Exit code 1 when
// something does not answer.
import { loadSettings, WEB_URL } from './config.js';
import { healthChecks, isHealthy } from './health.js';
import { main } from './run.js';

await main(async () => {
  const settings = loadSettings();
  const results = await Promise.all(
    healthChecks(settings).map(async ({ name, url }) => ({ name, ok: await isHealthy(url) })),
  );
  for (const { name, ok } of results) console.log(`${ok ? '✓' : '✗'} ${name}: ${ok ? 'running' : 'not responding'}`);
  console.log(`Address: ${WEB_URL}\nLogs: ${settings.logsDir}\nBackups: ${settings.backupsDir}`);
  if (results.some(({ ok }) => !ok)) process.exitCode = 1;
});
