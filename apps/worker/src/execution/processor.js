// One execution from `starting` to its final status (contract §7.8, §8.10).
import { setTimeout as sleep } from 'node:timers/promises';

import { AGENT_MODE, agentDefinitions, CLOSED, orchestratorMode } from '../agent/claude-arguments.js';
import { runClaudeCode } from '../agent/claude-code.js';
import { checkClaude } from '../agent/claude-checks.js';
import { buildAgents, buildPrompt } from '../agent/prompt.js';
import { childEnv } from '../system/child-env.js';
import { createGit } from '../system/git.js';
import { killRunProcesses } from '../system/processes.js';

import { removeAgentsFiles, writeAgentsFile } from './agents-file.js';
import { ExecutionFailure } from './failure.js';
import { persist } from './persist.js';
import { requireProjectFolder } from './project-folder.js';
import { canSuggest, createSuggester } from './suggester.js';

/** Version 2 has `agents`, the ones the main agent may start (ADR-008). */
const SNAPSHOT_VERSIONS = [1, 2];

/** Why a run was stopped, when nobody asked to cancel it. */
const STOP_FAILURES = Object.freeze({
  timed_out: 'The time limit was reached.',
  worker_stopped: 'The worker stopped during the run.',
  // Only seen when the request disappeared, which nothing does today.
  cancelled: 'The run was stopped.',
});
const stopFailure = (reason) => new ExecutionFailure(reason === 'cancelled' ? 'agent_failed' : reason, STOP_FAILURES[reason]);

/**
 * @param {{ queue: ReturnType<typeof import('./queue.js').createExecutionQueue>,
 *   config: { projectRoots: readonly string[], claudeCommand: string }, logger: object,
 *   env?: object, watchMs?: number, graceMs?: number, suggestionTimeoutMs?: number }} deps
 */
export function createProcessor({ queue, config, logger, env: source = process.env, watchMs = 1000, graceMs, suggestionTimeoutMs }) {
  const env = childEnv(source, config.projectRoots);
  const suggester = createSuggester({
    queue, claudeCommand: config.claudeCommand, logger, env, watchMs, graceMs, timeoutMs: suggestionTimeoutMs,
  });

  /**
   * Aborts `controller` when the time is up or a cancel was requested. The
   * clock is read each time: a timer would stand still while the computer sleeps.
   */
  async function watch(execution, controller, ended) {
    const deadline = execution.startedAt.getTime() + execution.timeoutSeconds * 1000;
    while (!ended.aborted && !controller.signal.aborted) {
      try {
        if (Date.now() >= deadline) controller.abort('timed_out');
        else if (await queue.isCancelRequested(execution.id)) controller.abort('cancelled');
      } catch {
        logger.warn('could not read the cancel request', { executionId: execution.id });
      }
      await sleep(watchMs, undefined, { signal: ended }).catch(() => {});
    }
  }

  const requireFolder = (snapshot) => requireProjectFolder(snapshot, config.projectRoots);

  async function prepare(execution, signal) {
    const snapshot = execution.inputSnapshot;
    if (!SNAPSHOT_VERSIONS.includes(snapshot.version)) {
      throw new ExecutionFailure('agent_failed', 'The execution was created by another version of DevPilot.');
    }
    const folder = await requireFolder(snapshot);
    const git = createGit({ folder, env, signal });
    let baseCommit;
    let hasSubmodules;
    let isClean;
    try {
      baseCommit = await git.headCommit();
      hasSubmodules = await git.hasSubmodules();
      isClean = hasSubmodules || (await git.isClean());
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ExecutionFailure('project_path_unavailable', 'Git could not read the project folder, or it has no commits yet.');
    }
    if (hasSubmodules) {
      const message = 'The project has Git submodules. Changes inside them would not be shown, so agents cannot work in it yet.';
      throw new ExecutionFailure('project_path_unavailable', message);
    }
    if (!isClean) {
      throw new ExecutionFailure('working_tree_not_clean', 'The project folder has uncommitted changes. Commit or stash them first.');
    }
    await checkClaude(config.claudeCommand, { env, signal });
    await queue.setBaseCommit(execution.id, baseCommit);
    return { folder, baseCommit };
  }

  /**
   * What the run changed. A diff that cannot be read, or a folder that is gone
   * (null), must not look like "no changes".
   */
  async function withChanges(outcome, { folder, baseCommit, executionId }) {
    try {
      if (folder === null) throw new Error('the project folder is gone');
      const { omittedFiles, ...changes } = await createGit({ folder, env }).changesSince(
        baseCommit,
        await queue.findWrittenPaths(executionId),
        { closed: CLOSED },
      );
      if (omittedFiles > 0) logger.warn('changed files left out of the list', { executionId, omittedFiles });
      return { ...outcome, ...changes };
    } catch {
      logger.error('could not read the changes', { executionId });
      const note = 'The changes could not be read: check the project folder with Git.';
      return outcome.status === 'completed'
        ? { ...outcome, status: 'failed', failure: new ExecutionFailure('agent_failed', note) }
        : { ...outcome, failure: new ExecutionFailure(outcome.failure.code, `${outcome.failure.message} ${note}`, outcome.failure) };
    }
  }

  /** A file that stays must not change the outcome of the run. */
  const cleanUp = (executionId) =>
    removeAgentsFiles(executionId).catch((error) => {
      logger.error('the file with the agents could not be removed', { executionId, code: error.code });
    });

  /** Runs the CLI, with the added agents if there are any, and returns when it is gone. */
  async function runAgent(execution, folder, signal) {
    const { id: executionId, inputSnapshot } = execution;
    const { agents } = inputSnapshot;
    try {
      const mode = agents
        ? orchestratorMode(await writeAgentsFile(executionId, agentDefinitions(buildAgents(inputSnapshot))), agents)
        : AGENT_MODE;
      return await runClaudeCode({
        command: config.claudeCommand,
        folder,
        env,
        prompt: buildPrompt(inputSnapshot, execution.prompt),
        executionId,
        signal,
        graceMs,
        mode,
        onStart: (model) => queue.markRunning(executionId, model),
        onEvent: (event) => queue.addEvent(executionId, event),
      });
    } finally {
      if (agents) await cleanUp(executionId);
    }
  }

  async function finish(executionId, outcome) {
    const status = await persist(() => queue.finish(executionId, outcome));
    const failureCode = status === 'failed' ? outcome.failure?.code : undefined;
    logger.info('execution finished', { executionId, status, failureCode });
  }

  return {
    /**
     * Runs an execution this worker has taken. `workerSignal` aborts when the
     * worker shuts down. Throws only when the outcome could not be stored or a
     * process survived; the worker must end then.
     */
    async run(execution, workerSignal) {
      const executionId = execution.id;
      logger.info('execution started', { executionId });
      const controller = new AbortController();
      const { signal } = controller;
      const onWorkerStop = () => controller.abort('worker_stopped');
      if (workerSignal.aborted) onWorkerStop();
      workerSignal.addEventListener('abort', onWorkerStop, { once: true });
      const ended = new AbortController();
      const watching = watch(execution, controller, ended.signal);

      let prepared = null;
      let outcome;
      try {
        prepared = await prepare(execution, signal);
        outcome = await runAgent(execution, prepared.folder, signal);
      } catch (error) {
        if (signal.aborted) outcome = { status: 'stopped', failure: null, result: null };
        else if (error instanceof ExecutionFailure) outcome = { status: 'failed', failure: error, result: null };
        else {
          logger.error('the run failed inside the worker', { executionId, error: error.name, code: error.code });
          const failure = new ExecutionFailure('agent_failed', 'The worker could not follow the run, so it was stopped.');
          outcome = { status: 'failed', failure, result: null };
        }
        // Whatever went wrong, nothing may go on changing files.
        await killRunProcesses(executionId);
      } finally {
        ended.abort();
        workerSignal.removeEventListener('abort', onWorkerStop);
        await watching;
      }

      if (outcome.status === 'stopped') outcome.failure = stopFailure(signal.reason);
      if (prepared) outcome = await withChanges(outcome, { ...prepared, executionId });
      // Not after a shutdown: nothing would be left to write the suggestion.
      const suggestionPending = !workerSignal.aborted && canSuggest(outcome);
      await finish(executionId, { ...outcome, suggestionPending });
      if (suggestionPending) await suggester.run(execution, { ...prepared, ...outcome }, workerSignal);
    },

    /**
     * Finishes executions left by a worker that crashed. Call it only while
     * holding the worker lock: otherwise they may still be running elsewhere.
     */
    async recover() {
      for (const execution of await queue.findAbandoned()) {
        const executionId = execution.id;
        logger.warn('finishing an execution left by an earlier worker', { executionId });
        await killRunProcesses(executionId);
        await cleanUp(executionId);
        const message =
          execution.baseCommit === null
            ? 'The worker stopped before the agent started.'
            : 'The worker stopped during the run. The changes were read later and may include your own.';
        let outcome = { status: 'stopped', failure: new ExecutionFailure('worker_stopped', message), result: null };
        if (execution.baseCommit !== null) {
          const folder = await requireFolder(execution.inputSnapshot).catch(() => null);
          outcome = await withChanges(outcome, { folder, baseCommit: execution.baseCommit, executionId });
        }
        await finish(executionId, outcome);
      }
    },
  };
}
