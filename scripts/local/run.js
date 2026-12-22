// Runs the commands of the local installation, and reports their failures.
import { spawnSync } from 'node:child_process';

import { InstallError, ROOT } from './config.js';

/**
 * Runs a command to the end. Its output goes to the terminal, or, with
 * `capture`, into the result. `stdin` and `stdout` take file descriptors. A failure throws unless `allowFailure` is set.
 *
 * @returns {{ ok: boolean, stdout: string }}
 */
export function run(command, args, { cwd = ROOT, env = process.env, capture = false, stdin, stdout, allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: [stdin ?? 'ignore', stdout ?? (capture ? 'pipe' : 'inherit'), capture ? 'pipe' : 'inherit'],
  });
  const ok = result.status === 0;
  if (!ok && !allowFailure) {
    const reason = result.error?.message ?? (result.stderr || `exit code ${result.status}`);
    throw new InstallError(`${command} ${args.slice(0, 3).join(' ')} failed: ${reason.trim()}`);
  }
  return { ok, stdout: result.stdout ?? '' };
}

/** Runs a script's main function; an `InstallError` is printed without a stack. */
export async function main(action) {
  try {
    await action();
  } catch (error) {
    console.error(error instanceof InstallError ? `\n${error.message}` : error);
    process.exitCode = 1;
  }
}
