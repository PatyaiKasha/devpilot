import { buildApp } from './app.js';
import { ConfigError, loadConfig } from './config/env.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Process entry point: validated config, listen, graceful shutdown. */
async function main() {
  let config;
  let app;
  try {
    config = loadConfig();
    app = await buildApp({ config });
  } catch (error) {
    if (error instanceof ConfigError) {
      // Fail fast before anything listens; the message lists names, never values.
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    const timer = setTimeout(() => {
      app.log.error('shutdown timed out, exiting');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timer.unref();
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'shutdown failed');
      process.exit(1);
    }
  }

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  
  process.on('unhandledRejection', (reason) => {
    app.log.fatal({ err: reason }, 'unhandled rejection');
    shutdown('unhandledRejection');
  });

  await app.listen({ host: config.host, port: config.port });
}

await main();
