// The Claude Code adapter (ADR-004, ADR-005): one run of the CLI, from start
// to the last of its processes.
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { setTimeout as sleep } from 'node:timers/promises';

import { ExecutionFailure } from '../execution/failure.js';
import { findRunProcesses, killRunProcesses, RUN_MARKER } from '../system/processes.js';

import { AGENT_MODE } from './claude-arguments.js';
import { checkFirstMessage, createEventTranslator } from './claude-events.js';

/**
 * `setpriv` (util-linux) asks the kernel to kill the CLI when the worker dies,
 * however that happens, and then becomes the CLI: the process ID stays the
 * same. Without it the agent goes on changing files after a crash.
 */
const DIE_WITH_WORKER = ['setpriv', '--pdeathsig', 'KILL', '--'];

/** The CLI ends about 0.8 s after SIGTERM. */
export const STOP_GRACE_MS = 5000;
/** After a stop, how long output may stay open without a process to write it. */
const OUTPUT_GRACE_MS = 2000;
/** A line holds at most a few file contents. */
const MAX_LINE_LENGTH = 64_000_000;

/** Lines separated by `\n` only: `readline` also splits at U+2028, which JSON leaves unescaped. */
async function* readLines(stream) {
  const decoder = new StringDecoder('utf8');
  let rest = '';
  for await (const chunk of stream) {
    const lines = (rest + decoder.write(chunk)).split('\n');
    rest = lines.pop();
    if (rest.length > MAX_LINE_LENGTH) throw new ExecutionFailure('agent_failed', 'Claude Code wrote output that cannot be read.');
    yield* lines;
  }
  rest += decoder.end();
  if (rest !== '') yield rest;
}

function parseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/**
 * Runs the agent and returns when no process of the run is left. `mode`
 * (claude-arguments.js) is what it is started with and allowed to use.
 *
 * `onStart(model)` is called once the first message has been checked, `onEvent`
 * for every translated event, one at a time. An error thrown by either stops
 * the run and is passed on. Aborting `signal` stops the run in two steps:
 * SIGTERM, then after `graceMs` SIGKILL to every process of the run.
 *
 * @returns {Promise<{ status: 'completed' | 'failed' | 'stopped', failure: ExecutionFailure | null,
 *   result: string | null }>} `stopped`: `signal` ended the run before the agent had finished.
 */
export async function runClaudeCode({
  command, folder, env, prompt, executionId, signal, onStart, onEvent, graceMs = STOP_GRACE_MS, mode = AGENT_MODE,
}) {
  if (signal.aborted) return { status: 'stopped', failure: null, result: null };

  // `detached`: Ctrl+C in the worker's terminal must not reach the CLI; the worker stops it itself.
  const [launcher, ...launcherArguments] = DIE_WITH_WORKER;
  const child = spawn(launcher, [...launcherArguments, command, ...mode.args], {
    cwd: folder,
    env: { ...env, ...mode.env, [RUN_MARKER]: executionId },
    stdio: ['pipe', 'pipe', 'ignore'],
    detached: true,
  });
  let startError = null;
  let hasExited = false;
  const exited = new Promise((resolve) => {
    const onEnd = (error) => {
      if (error instanceof Error) startError = error;
      hasExited = true;
      resolve();
    };
    child.once('exit', onEnd);
    child.once('error', onEnd);
  });
  // The CLI may end before it has read the prompt.
  child.stdin.on('error', () => {});
  child.stdin.end(prompt);

  let stopping = null;
  function stop(waitMs) {
    stopping ??= (async () => {
      // Listed first: when the CLI has ended, its children no longer lead back to it.
      const known = hasExited ? [] : findRunProcesses(executionId, child.pid);
      if (waitMs > 0) {
        child.kill('SIGTERM');
        await Promise.race([exited, sleep(waitMs, undefined, { ref: false })]);
      }
      await killRunProcesses(executionId, { rootPid: hasExited ? undefined : child.pid, known });
      await exited;
      setTimeout(() => child.stdout.destroy(), OUTPUT_GRACE_MS).unref();
    })();
    // Awaited below; until then a failure must not end the worker.
    stopping.catch(() => {});
    return stopping;
  }
  const onAbort = () => stop(graceMs);
  signal.addEventListener('abort', onAbort, { once: true });
  // A normal end can leave processes behind too, and they would keep the output open.
  const cleaned = exited.then(() => stopping ?? killRunProcesses(executionId));
  cleaned.catch(() => {});

  const translator = createEventTranslator(folder, mode);
  let failure = null;
  let isStarted = false;
  try {
    for await (const line of readLines(child.stdout)) {
      if (failure) continue; // stopped by us: only wait for the end
      if (line.trim() === '') continue;
      const message = parseLine(line);
      if (!isStarted) {
        failure = checkFirstMessage(message, mode);
        if (failure) {
          stop(0); // at once, before the agent acts
          continue;
        }
        isStarted = true;
        await onStart(typeof message.model === 'string' && message.model !== '' ? message.model : null);
        continue;
      }
      for (const event of translator.translate(message)) await onEvent(event);
      failure = translator.violation();
      if (failure) stop(0);
    }
  } catch (error) {
    if (error instanceof ExecutionFailure) failure = error;
    else if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      await stop(0);
      throw error;
    }
    stop(0);
  } finally {
    signal.removeEventListener('abort', onAbort);
    await exited;
    await cleaned;
    await stopping;
  }

  const result = translator.lastMessage();
  if (startError) {
    failure = new ExecutionFailure('cli_unavailable', 'Claude Code could not be started. Check that it and `setpriv` (util-linux) are installed.');
  }
  if (failure) return { status: 'failed', failure, result };
  if (translator.succeeded()) return { status: 'completed', failure: null, result };
  if (signal.aborted) return { status: 'stopped', failure: null, result };
  if (!isStarted) {
    return { status: 'failed', failure: new ExecutionFailure('cli_unavailable', 'Claude Code ended before it started working.'), result };
  }
  return { status: 'failed', failure: translator.failure(), result };
}
