// Health checks of the running local installation.
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import { InstallError, WEB_PORT } from './config.js';

/** What `pnpm local:start` waits for and `pnpm local:status` reports. */
export function healthChecks(settings) {
  return [
    { name: 'API and database', url: `${settings.apiOrigin}/health/ready` },
    { name: 'Web app', url: `http://127.0.0.1:${WEB_PORT}/` },
  ];
}

export async function isHealthy(url, { timeoutMs = 5000 } = {}) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Asks the API for the worker: `running`, `not running`, or `unknown` when
 * there is no answer. DevPilot works without it, so this is no health check.
 */
export async function workerState(settings, { timeoutMs = 5000 } = {}) {
  try {
    const response = await fetch(`${settings.apiOrigin}/api/v1/executions/worker`, { signal: AbortSignal.timeout(timeoutMs) });
    const { data } = await response.json();
    if (typeof data?.running === 'boolean') return data.running ? 'running' : 'not running';
  } catch {
    // No API, or something else on its port.
  }
  return 'unknown';
}

/** Waits until every check passes. Throws at the deadline; stops early when `signal` aborts. */
export async function waitUntilHealthy(checks, { timeoutMs = 60_000, intervalMs = 250, signal } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (const { name, url } of checks) {
    while (!(await isHealthy(url))) {
      if (signal?.aborted) return;
      if (Date.now() > deadline) throw new InstallError(`${name} did not become ready in ${timeoutMs / 1000} s.`);
      await sleep(intervalMs);
    }
  }
}

function isPortInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

/** Refuses to go on while DevPilot, or `pnpm dev`, uses the ports of the installation. */
export async function assertNotRunning(settings) {
  for (const port of [settings.apiPort, WEB_PORT]) {
    if (await isPortInUse(port)) {
      throw new InstallError(`Port ${port} is in use. Stop DevPilot (Ctrl+C where it runs) or \`pnpm dev\` first.`);
    }
  }
}
