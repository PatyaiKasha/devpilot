import { setTimeout as sleep } from 'node:timers/promises';

import { LOCAL_ACTOR_ID } from '@devpilot/api/shared';
import { createDbClient } from '@devpilot/database';

import { createCommitter } from './execution/committer.js';
import { createProcessor } from './execution/processor.js';
import { createExecutionQueue } from './execution/queue.js';
import { acquireWorkerLock } from './execution/worker-lock.js';

export class WorkerError extends Error {
  name = 'WorkerError';
}

/**
 * Runs queued executions one at a time until `signal` aborts; a run in
 * progress is then stopped and stored. Commits that the owner asked for are
 * made between runs, before the next one: it needs a clean folder. Throws
 * when the worker cannot go on.
 *
 * @param {{ config: ReturnType<typeof import('./config.js').loadConfig>, logger: object, signal: AbortSignal,
 *   ownerId?: string, pollMs?: number, processorOptions?: object }} options
 */
export async function runWorker({ config, logger, signal, ownerId = LOCAL_ACTOR_ID, pollMs = 1000, processorOptions }) {
  if (process.platform !== 'linux') throw new WorkerError('The worker runs on Linux only: it finds processes through /proc.');

  const lockLost = new AbortController();
  const lock = await acquireWorkerLock({ databaseUrl: config.databaseUrl, ownerId, onLost: () => lockLost.abort() });
  if (!lock) throw new WorkerError('Another worker is already running for this database.');

  const db = createDbClient({ connectionString: config.databaseUrl });
  const stop = AbortSignal.any([signal, lockLost.signal]);
  try {
    const queue = createExecutionQueue(db, { ownerId });
    const processor = createProcessor({ queue, config, logger, ...processorOptions });
    const committer = createCommitter({ queue, config, logger });
    await processor.recover();
    logger.info('worker started');
    while (!stop.aborted) {
      const request = await queue.findCommitRequest();
      if (request) {
        await committer.run(request);
        continue;
      }
      const execution = await queue.takeNext();
      if (execution) await processor.run(execution, stop);
      else await sleep(pollMs, undefined, { signal: stop }).catch(() => {});
    }
  } finally {
    await db.$disconnect();
    await lock.release();
  }
  if (lockLost.signal.aborted && !signal.aborted) throw new WorkerError('The connection to the database was lost.');
  logger.info('worker stopped');
}
