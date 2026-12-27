// The real worker process: lock, crash recovery and shutdown.
import { spawn } from 'node:child_process';
import { renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { LOCAL_ACTOR_ID, workerLockName } from '@devpilot/api/shared';
import { createDbClient } from '@devpilot/database';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

// Not part of the package's exports: only this test needs the API's side of the lock.
import { createExecutionRepository } from '../../api/src/modules/executions/execution.repository.js';

import { agentsFilesOf, createFixtures, createWorkspace, git, isAlive, TEST_DATABASE_URL, waitFor } from './helpers.js';

const WORKER = fileURLToPath(new URL('../src/worker.js', import.meta.url));

describe.skipIf(!TEST_DATABASE_URL)('worker process', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let workspace;
  let fixtures;
  let workers;

  beforeEach(async () => {
    workers = [];
    workspace = createWorkspace();
    fixtures = createFixtures(db, LOCAL_ACTOR_ID, workspace);
    await fixtures.cleanUp();
  });
  afterEach(async () => {
    for (const worker of workers) worker.child.kill('SIGKILL');
    for (const { pid, childPid } of workspace.records()) {
      for (const left of [pid, childPid]) if (left && isAlive(left)) process.kill(left, 'SIGKILL');
    }
    await fixtures.cleanUp();
    workspace.remove();
  });
  afterAll(() => db?.$disconnect());

  function startWorker(fake, env = {}) {
    const child = spawn(process.execPath, [WORKER], {
      env: {
        PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: TEST_DATABASE_URL, AUTH_ADAPTER: 'local',
        PROJECT_ROOTS: workspace.root, CLAUDE_CODE_PATH: workspace.fakeClaude(fake), ...env,
      },
    });
    const worker = { child, output: '', exited: new Promise((resolve) => child.once('exit', resolve)) };
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (worker.output += chunk));
    workers.push(worker);
    return worker;
  }
  const isReady = (worker) => waitFor(() => worker.output.includes('worker started'));
  const isRunning = (id) => waitFor(async () => (await fixtures.read(id)).events.some((e) => e.eventType === 'tool_used'));
  const isFinished = (id) => waitFor(async () => (await fixtures.read(id)).finishedAt);

  it('runs queued executions one after another and stops on SIGTERM', async () => {
    const worker = startWorker({ scenario: 'silent' });
    const first = await fixtures.createExecution();
    const second = await fixtures.createExecution();
    await isFinished(first.id);
    await isFinished(second.id);
    worker.child.kill('SIGTERM');
    expect(await worker.exited).toBe(0);
  });

  it('makes a requested commit before it starts the next run, which needs a clean folder', async () => {
    git(workspace.project, 'config', 'user.name', 'The Owner');
    git(workspace.project, 'config', 'user.email', 'owner@example.com');
    const first = await fixtures.createExecution();
    const worker = startWorker({ scenario: 'success' });
    await isFinished(first.id);
    worker.child.kill('SIGTERM');
    await worker.exited;

    await db.agentExecution.update({ where: { id: first.id }, data: { commitState: 'requested', commitMessage: 'Reviewed', commitRequestedAt: new Date() } });
    const second = await fixtures.createExecution();
    startWorker({ scenario: 'success' });
    await isFinished(second.id);
    expect((await fixtures.read(first.id)).commitState).toBe('committed');
    // The second run started and changed nothing: the files already have these texts.
    expect(await fixtures.read(second.id)).toMatchObject({ status: 'completed', changedFiles: [], changesTree: null });
  });

  it('refuses to start beside another worker', async () => {
    await isReady(startWorker({ scenario: 'silent' }));
    const second = startWorker({ scenario: 'silent' });
    expect(await second.exited).toBe(1);
    expect(second.output).toContain('Another worker is already running');
  });

  it('is seen by the API while it runs, and no longer after a stop or a crash', async () => {
    const isSeen = () => createExecutionRepository(db).isWorkerRunning(LOCAL_ACTOR_ID);
    expect(await isSeen()).toBe(false);
    for (const [signal, exitCode] of [['SIGTERM', 0], ['SIGKILL', null]]) {
      const worker = startWorker({ scenario: 'silent' });
      await isReady(worker);
      expect(await isSeen()).toBe(true);
      worker.child.kill(signal);
      expect(await worker.exited).toBe(exitCode);
      // PostgreSQL notices the closed connection a moment later.
      await waitFor(async () => !(await isSeen()));
    }
  });

  it('starts while the API is reading its state', async () => {
    // A lock taken by the reading would last until the end of this transaction.
    await db.$transaction(
      async (tx) => {
        const { isWorkerRunning } = createExecutionRepository(tx);
        expect(await isWorkerRunning(LOCAL_ACTOR_ID)).toBe(false);
        await isReady(startWorker({ scenario: 'silent' }));
        expect(await isWorkerRunning(LOCAL_ACTOR_ID)).toBe(true);
      },
      { timeout: 20_000 },
    );
  });

  it('stores a run that shutdown interrupted', async () => {
    const { id } = await fixtures.createExecution();
    const worker = startWorker({ scenario: 'hang' });
    await isRunning(id);
    worker.child.kill('SIGINT');
    expect(await worker.exited).toBe(0);
    expect(await fixtures.read(id)).toMatchObject({ status: 'failed', failureCode: 'worker_stopped' });
    expect(isAlive(workspace.records().at(-1).childPid)).toBe(false);
  });

  it('after a crash, the CLI ends at once, and the next worker stops the rest and finishes the execution', async () => {
    const { id } = await fixtures.createExecution();
    const crashed = startWorker({ scenario: 'hang' });
    await isRunning(id);
    crashed.child.kill('SIGKILL');
    await crashed.exited;
    const left = workspace.records().at(-1);
    // The kernel ends the CLI with the worker, before anyone starts another one.
    await waitFor(() => !isAlive(left.pid));
    expect(isAlive(left.childPid)).toBe(true);

    await isReady(startWorker({ scenario: 'silent' }));
    expect(isAlive(left.childPid)).toBe(false);
    const record = await fixtures.read(id);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'worker_stopped' });
    expect(record.changedFiles).toHaveLength(2);
  });

  it('after a crash of an orchestrated run, no process and no file with the agents is left', async () => {
    const { id } = await fixtures.createExecution({ isOrchestrated: true });
    const crashed = startWorker({ scenario: 'orchestrateHang' });
    await isRunning(id);
    crashed.child.kill('SIGKILL');
    await crashed.exited;
    const left = workspace.records().find((entry) => entry.childPid);
    expect(agentsFilesOf(id)).toHaveLength(1);

    await isReady(startWorker({ scenario: 'silent' }));
    expect(agentsFilesOf(id)).toEqual([]);
    expect([left.pid, left.childPid].filter(isAlive)).toEqual([]);
    const record = await fixtures.read(id);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'worker_stopped', changedFiles: [{ path: 'a.txt' }] });
  });

  it('after a crash during the call for a commit message, the run stays finished and the next one starts', async () => {
    const { id } = await fixtures.createExecution();
    const crashed = startWorker({ scenario: 'success', suggestion: 'hang' });
    await waitFor(() => workspace.suggestionCalls().length > 0);
    crashed.child.kill('SIGKILL');
    await crashed.exited;
    await waitFor(() => !isAlive(workspace.suggestionCalls()[0].pid));
    const before = await fixtures.read(id);
    expect(before).toMatchObject({ status: 'completed', changesTree: expect.any(String) });

    git(workspace.project, 'stash', '-qu');
    const next = await fixtures.createExecution();
    startWorker({ scenario: 'silent' });
    await isFinished(next.id);
    expect(await fixtures.read(id)).toEqual(before);
  });

  it('after a crash, a run with a cancel request becomes cancelled', async () => {
    const { id } = await fixtures.createExecution({ status: 'running', startedAt: new Date(), cancelRequestedAt: new Date() });
    await isReady(startWorker({ scenario: 'silent' }));
    expect((await fixtures.read(id)).status).toBe('cancelled');
  });

  it('after a crash, says so when the project folder is gone', async () => {
    const { id } = await fixtures.createExecution({ status: 'running', startedAt: new Date(), baseCommit: 'a'.repeat(40) });
    renameSync(workspace.project, `${workspace.project}-old`);
    await isReady(startWorker({ scenario: 'silent' }));
    const record = await fixtures.read(id);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'worker_stopped' });
    expect(record.failureMessage).toContain('could not be read');
  });

  it('stops the run and exits when the database connection that holds the lock is lost', async () => {
    // Stands for the worker of an installed DevPilot: the same lock in another database of this server.
    const otherUrl = new URL(TEST_DATABASE_URL);
    otherUrl.pathname = '/postgres';
    const other = new pg.Client({ connectionString: otherUrl.href });
    other.on('error', () => {}); // The query below reports a lost connection.
    await other.connect();
    try {
      await other.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [workerLockName(LOCAL_ACTOR_ID)]);
      const { id } = await fixtures.createExecution();
      const worker = startWorker({ scenario: 'hang' });
      await isRunning(id);
      // `pg_locks` shows the locks of every database, so the filter on the database matters.
      const ended = await db.$queryRaw`SELECT pg_terminate_backend(pid) AS ended FROM pg_locks
        WHERE locktype = 'advisory' AND granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND ((classid::bigint << 32) | objid::bigint) = hashtextextended(${workerLockName(LOCAL_ACTOR_ID)}::text, 0)`;
      expect(ended).toEqual([{ ended: true }]);
      expect(await worker.exited).toBe(1);
      expect(worker.output).toContain('connection to the database was lost');
      expect(isAlive(workspace.records().at(-1).childPid)).toBe(false);
      await expect(other.query('SELECT 1')).resolves.toBeDefined();
    } finally {
      await other.end().catch(() => {});
    }
  });

  it.each([['the dev adapter', { AUTH_ADAPTER: 'dev' }], ['no adapter', { AUTH_ADAPTER: '' }]])('refuses to start with %s', async (_name, env) => {
    const worker = startWorker({ scenario: 'silent' }, env);
    expect(await worker.exited).toBe(1);
    expect(worker.output).toContain('AUTH_ADAPTER: must be local');
  });
});
