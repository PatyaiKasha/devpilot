import { spawn } from 'node:child_process';

/**
 * Runs a short command without a shell and collects its output, up to
 * `maxBytes`; then the command is stopped and `truncated` is set. Rejects when
 * it cannot start, when `signal` aborts, or after `timeoutMs`. A non-zero exit
 * code is a result, not an error.
 *
 * @returns {Promise<{ code: number | null, stdout: Buffer, truncated: boolean }>}
 */
export function runCommand(command, args, { cwd, env, signal, timeoutMs = 60_000, maxBytes = 10_000_000 }) {
  return new Promise((resolve, reject) => {
    const signals = [AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])];
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'ignore'],
      signal: AbortSignal.any(signals),
      killSignal: 'SIGKILL',
    });
    const chunks = [];
    let size = 0;
    let truncated = false;
    child.stdout.on('data', (chunk) => {
      if (truncated) return;
      chunks.push(chunk);
      size += chunk.length;
      if (size > maxBytes) {
        truncated = true;
        child.kill('SIGKILL');
      }
    });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout: Buffer.concat(chunks), truncated }));
  });
}
