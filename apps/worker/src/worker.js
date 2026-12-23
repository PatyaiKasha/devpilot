// Process entry point: validated settings, one worker, graceful shutdown.
import { ConfigError, loadConfig } from './config.js';
import { runWorker, WorkerError } from './run-worker.js';
import { createLogger } from './system/logger.js';

const logger = createLogger();
const stopping = new AbortController();
// `on`, not `once`: Ctrl+C may arrive twice, from the terminal and from pnpm.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stopping.abort());

try {
  await runWorker({ config: loadConfig(), logger, signal: stopping.signal });
} catch (error) {
  if (error instanceof ConfigError || error instanceof WorkerError) console.error(error.message);
  else logger.error('worker failed', { error: error.name, code: error.code });
  process.exitCode = 1;
}
