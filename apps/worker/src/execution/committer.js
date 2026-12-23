// The commit of a run's changes, which the owner asked for on its page
// (contract §7.8 and §8.10, ADR-005 addition). It commits exactly what the
// page showed, or nothing.
import { setTimeout as sleep } from 'node:timers/promises';

import { childEnv } from '../system/child-env.js';
import { createGit } from '../system/git.js';

import { ExecutionFailure } from './failure.js';
import { persist } from './persist.js';
import { requireProjectFolder } from './project-folder.js';

const REFRESH_ATTEMPTS = 5;

/** Our own texts for the page of the run; the output of Git never goes into them. */
const refuse = {
  expired: () => new ExecutionFailure('request_expired', 'The request waited for the worker for more than 24 hours.'),
  headMoved: () => new ExecutionFailure('head_moved', 'The project is no longer at the commit the run started from.'),
  differ: () => new ExecutionFailure('changes_differ', 'The files or the staged changes are not the ones the run left.'),
  filter: () => new ExecutionFailure('filter_not_allowed', 'Git is configured with a filter other than Git LFS.'),
  author: () => new ExecutionFailure('author_unknown', 'Git has no user.name or user.email for this project.'),
  unfinished: () => new ExecutionFailure('commit_failed', 'A merge, rebase, cherry-pick or revert is not finished in the project.'),
  git: () => new ExecutionFailure('commit_failed', 'Git could not make the commit.'),
};

/**
 * @param {{ queue: ReturnType<typeof import('./queue.js').createExecutionQueue>,
 *   config: { projectRoots: readonly string[] }, logger: object, env?: object }} deps
 */
export function createCommitter({ queue, config, logger, env: source = process.env }) {
  const env = childEnv(source, config.projectRoots);

  /**
   * The commit exists now, so nothing here may turn it into a failure. Another
   * Git command can hold the index for a moment.
   */
  async function refreshIndex(git, { id, baseCommit }, commit) {
    for (let attempt = 1; attempt <= REFRESH_ATTEMPTS; attempt += 1) {
      const done = await git.refreshIndex({ baseCommit, commit }).catch(() => false);
      if (done) return;
      await sleep(attempt * 100);
    }
    logger.warn('the commit was made, but the index of the project could not be refreshed', { executionId: id });
  }

  /** Makes the commit and returns its hash, or throws an `ExecutionFailure` with nothing changed. */
  async function commit(request) {
    const { id, baseCommit, changesTree: tree, commitMessage: message, commitRequestedAt: date } = request;
    // With a hash, an earlier worker may have made the commit and stopped before it could say so.
    if (request.commitHash === null && queue.isCommitRequestExpired(request)) throw refuse.expired();
    const git = createGit({ folder: await requireProjectFolder(request.inputSnapshot, config.projectRoots), env });
    if (request.commitHash !== null && (await git.contains(request.commitHash))) {
      if ((await git.headCommit()) === request.commitHash) await refreshIndex(git, request, request.commitHash);
      return request.commitHash;
    }

    if ((await git.headCommit()) !== baseCommit) throw refuse.headMoved();
    if (await git.hasUnfinishedOperation()) throw refuse.unfinished();
    if (await git.hasUnsafeFilters()) throw refuse.filter();
    if (!(await git.hasAuthor())) throw refuse.author();
    const changes = { baseCommit, tree, writtenPaths: await queue.findWrittenPaths(id) };
    if (!(await git.hasSameChanges(changes))) throw refuse.differ();

    const hash = await git.writeCommit({ ...changes, message, date });
    if (hash === null) throw refuse.differ();
    await queue.setCommitHash(id, hash);
    // The answer can get lost, so what counts is where `HEAD` is.
    const moved = await git.moveHead({ baseCommit, commit: hash, message }).catch(() => false);
    if (!moved) {
      const head = await git.headCommit();
      if (head !== hash) throw head === baseCommit ? refuse.git() : refuse.headMoved();
    }
    await refreshIndex(git, request, hash);
    return hash;
  }

  return {
    /**
     * Answers one request (`queue.findCommitRequest`). Throws only when the
     * outcome could not be stored; the worker must end then, and the next one
     * takes the request again.
     */
    async run(request) {
      const executionId = request.id;
      let outcome;
      try {
        outcome = { hash: await commit(request) };
      } catch (error) {
        const isExpected = error instanceof ExecutionFailure;
        if (!isExpected) logger.error('the commit failed inside the worker', { executionId, error: error.name, code: error.code });
        outcome = { failure: isExpected ? error : refuse.git() };
      }
      await persist(() => queue.finishCommit(executionId, outcome));
      logger.info('commit request finished', { executionId, failureCode: outcome.failure?.code });
    },
  };
}
