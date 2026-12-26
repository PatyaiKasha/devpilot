// The commit message suggested for a finished run (contract §7.8, ADR-005
// addition, D-022): one short call of the CLI without tools. The run is
// stored before it, so whatever happens here changes nothing but the suggestion.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { SUGGESTION_MODE } from '../agent/claude-arguments.js';
import { runClaudeCode } from '../agent/claude-code.js';
import { buildSuggestionPrompt, cleanSuggestion } from '../agent/suggestion-prompt.js';
import { createGit } from '../system/git.js';

import { persist } from './persist.js';

/** With the time to stop, well below `COMMIT_SUGGESTION_MINUTES_MAX`: the next run waits for it. */
const TIMEOUT_MS = 60_000;
const SUBJECTS = 10;
/** After these the CLI would only fail again. */
const CLI_FAILURES = new Set(['cli_unavailable', 'not_signed_in', 'vendor_key_in_use', 'plan_limit_reached']);

/** Whether a run with this outcome gets a suggestion. */
export const canSuggest = ({ changesTree, committableDiff, failure }) =>
  Boolean(changesTree) && committableDiff !== null && !CLI_FAILURES.has(failure?.code);

/**
 * @param {{ queue: ReturnType<typeof import('./queue.js').createExecutionQueue>, claudeCommand: string,
 *   logger: object, env: object, watchMs: number, graceMs?: number, timeoutMs?: number }} deps `env`: already
 *   limited by `childEnv`
 */
export function createSuggester({ queue, claudeCommand, logger, env, watchMs, graceMs, timeoutMs = TIMEOUT_MS }) {
  /** Aborts when the owner asked for the commit: it waits for the worker, and needs no suggestion any more. */
  async function watch(executionId, controller, ended) {
    while (!ended.aborted && !controller.signal.aborted) {
      if (await queue.isCommitRequested(executionId).catch(() => false)) controller.abort();
      await sleep(watchMs, undefined, { signal: ended }).catch(() => {});
    }
  }

  async function ask(execution, { folder, baseCommit, changedFiles, committableDiff }, signal) {
    const subjects = await createGit({ folder, env, signal }).lastSubjects(baseCommit, SUBJECTS);
    const prompt = buildSuggestionPrompt({
      subjects,
      taskTitle: execution.inputSnapshot.task?.title,
      request: execution.prompt,
      changedFiles,
      diff: committableDiff,
    });
    // Never the project folder: see `SUGGESTION_MODE`.
    const emptyFolder = await mkdtemp(path.join(tmpdir(), 'devpilot-suggestion-'));
    try {
      const { status, result, failure } = await runClaudeCode({
        command: claudeCommand,
        folder: emptyFolder,
        env,
        prompt,
        executionId: execution.id,
        signal,
        graceMs,
        mode: SUGGESTION_MODE,
        onStart: () => {},
        onEvent: () => {},
      });
      if (status === 'completed') return result === null ? null : cleanSuggestion(result);
      logger.warn('no commit message was suggested', { executionId: execution.id, failureCode: failure?.code });
      return null;
    } finally {
      await rm(emptyFolder, { recursive: true, force: true });
    }
  }

  return {
    /** Writes the suggestion of a run stored with `suggestionPending`, or that there is none. Never throws. */
    async run(execution, changes, workerSignal) {
      const executionId = execution.id;
      const controller = new AbortController();
      const ended = new AbortController();
      const watching = watch(executionId, controller, ended.signal);
      let message = null;
      try {
        const signal = AbortSignal.any([workerSignal, controller.signal, AbortSignal.timeout(timeoutMs)]);
        message = await ask(execution, changes, signal);
      } catch (error) {
        logger.warn('the call for a commit message failed inside the worker', { executionId, error: error.name, code: error.code });
      } finally {
        ended.abort();
        await watching;
      }
      await persist(() => queue.finishSuggestion(executionId, message)).catch((error) => {
        logger.error('the suggestion could not be stored', { executionId, error: error.name, code: error.code });
      });
    },
  };
}
