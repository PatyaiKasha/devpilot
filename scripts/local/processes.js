// The processes of the running installation: what they are, start and stop.
import { spawn } from 'node:child_process';
import { closeSync, openSync, renameSync } from 'node:fs';
import path from 'node:path';

import { ROOT, WEB_PORT } from './config.js';

/** Longer than the API's own shutdown limit (10 s). */
const STOP_TIMEOUT_MS = 12_000;
/** The worker stops the agent first (up to 10 s), then reads and stores its changes. */
const WORKER_STOP_TIMEOUT_MS = 30_000;

/**
 * What `pnpm local:start` runs. DevPilot stops when a `required` process ends;
 * without the worker, only queued agent executions wait.
 */
export function installationProcesses(platform = process.platform) {
  const web = ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(WEB_PORT)];
  return [
    { name: 'api', args: ['src/server.js'], cwd: path.join(ROOT, 'apps/api'), required: true, stopTimeoutMs: STOP_TIMEOUT_MS },
    { name: 'web', args: web, cwd: path.join(ROOT, 'apps/web'), required: true, stopTimeoutMs: STOP_TIMEOUT_MS },
    // It finds the processes of a run through /proc.
    ...(platform === 'linux'
      ? [{ name: 'worker', args: ['src/worker.js'], cwd: path.join(ROOT, 'apps/worker'), required: false, stopTimeoutMs: WORKER_STOP_TIMEOUT_MS }]
      : []),
  ];
}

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

export function startProcess({ name, args, cwd, required, stopTimeoutMs }, { env, logsDir }) {
  const log = openLog(logsDir, name);
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', log.fd, log.fd] });
  closeSync(log.fd);
  const exited = new Promise((resolve) => {
    child.once('exit', resolve);
    child.once('error', resolve);
  });
  return { name, required, stopTimeoutMs, child, exited, logFile: log.file };
}

export async function stopProcess({ child, exited, stopTimeoutMs }) {
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), stopTimeoutMs);
  await exited;
  clearTimeout(timer);
}

/** Resolves with the first required process that ends; `onOptionalExit` hears about the others. */
export function watchProcesses(processes, onOptionalExit) {
  for (const item of processes) if (!item.required) item.exited.then(() => onOptionalExit(item));
  return Promise.race(processes.filter((item) => item.required).map((item) => item.exited.then(() => item)));
}
