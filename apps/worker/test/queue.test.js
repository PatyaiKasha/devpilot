import { createDbClient } from '@devpilot/database';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createExecutionQueue, ExecutionLostError } from '../src/execution/queue.js';

import { createFixtures, TEST_DATABASE_URL } from './helpers.js';

const OWNER = '30bce500-0000-4000-8000-000000000002';
const HOUR_MS = 3_600_000;

describe.skipIf(!TEST_DATABASE_URL)('execution queue', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  const fixtures = createFixtures(db, OWNER, { project: '/srv/projects/app' });
  const queue = createExecutionQueue(db, { ownerId: OWNER });
  const hoursAgo = (hours) => new Date(Date.now() - hours * HOUR_MS);

  beforeEach(() => fixtures.cleanUp());
  afterAll(async () => {
    if (db) await fixtures.cleanUp();
    await db?.$disconnect();
  });

  it('takes the oldest queued execution and nothing while it is active', async () => {
    const newer = await fixtures.createExecution({ createdAt: hoursAgo(1) });
    const older = await fixtures.createExecution({ createdAt: hoursAgo(2) });
    expect(await queue.takeNext()).toMatchObject({ id: older.id, status: 'starting', startedAt: expect.any(Date) });
    expect(await queue.takeNext()).toBeNull();
    await queue.finish(older.id, { status: 'completed', result: 'ok' });
    expect((await queue.takeNext()).id).toBe(newer.id);
  });

  it('never gives two workers an execution at the same time', async () => {
    const other = createDbClient({ connectionString: TEST_DATABASE_URL });
    try {
      const second = createExecutionQueue(other, { ownerId: OWNER });
      for (let round = 0; round < 10; round += 1) {
        await fixtures.cleanUp();
        await fixtures.createExecution();
        await fixtures.createExecution();
        const taken = await Promise.all([queue.takeNext(), second.takeNext(), queue.takeNext(), second.takeNext()]);
        expect(taken.filter(Boolean)).toHaveLength(1);
      }
    } finally {
      await other.$disconnect();
    }
  });

  it('does not start an execution created more than 24 hours ago', async () => {
    const expired = [await fixtures.createExecution({ createdAt: hoursAgo(48) }), await fixtures.createExecution({ createdAt: hoursAgo(24.01) })];
    const fresh = await fixtures.createExecution({ createdAt: hoursAgo(23.99) });
    expect((await queue.takeNext()).id).toBe(fresh.id);
    for (const { id } of expired) {
      const record = await fixtures.read(id);
      expect(record).toMatchObject({ status: 'failed', failureCode: 'queue_expired', startedAt: null, finishedAt: expect.any(Date) });
      expect(record.events.map((event) => event.payload)).toEqual([{ status: 'failed' }]);
    }
  });

  it('skips cancelled executions and those of other owners', async () => {
    await fixtures.createExecution({ status: 'cancelled', cancelRequestedAt: new Date(), finishedAt: new Date() });
    const stranger = createExecutionQueue(db, { ownerId: '30bce500-0000-4000-8000-0000000000ff' });
    await fixtures.createExecution();
    expect(await stranger.takeNext()).toBeNull();
    expect(await queue.takeNext()).not.toBeNull();
  });

  it('waits for a cancel that holds the row, and then leaves the execution alone', async () => {
    const { id } = await fixtures.createExecution();
    let taking;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agent_executions WHERE id = ${id}::uuid FOR UPDATE`;
      taking = queue.takeNext();
      await new Promise((resolve) => setTimeout(resolve, 200));
      const now = new Date();
      await tx.agentExecution.update({ where: { id }, data: { status: 'cancelled', cancelRequestedAt: now, finishedAt: now } });
    });
    expect(await taking).toBeNull();
    expect((await fixtures.read(id)).status).toBe('cancelled');
  });

  it('never changes a finished execution', async () => {
    const { id } = await fixtures.createExecution();
    await queue.takeNext();
    await queue.finish(id, { status: 'completed', result: 'first' });
    expect(await queue.finish(id, { status: 'failed', failure: { code: 'agent_failed', message: 'x' }, result: null })).toBe('completed');
    await expect(queue.addEvent(id, { type: 'message', payload: { text: 'late' } })).rejects.toThrow(ExecutionLostError);
    await expect(queue.markRunning(id, null)).rejects.toThrow(ExecutionLostError);
    expect(await fixtures.read(id)).toMatchObject({ status: 'completed', result: 'first', events: { length: 2 } });
  });

  it('a stopped run is cancelled only when that was requested', async () => {
    const failure = { code: 'worker_stopped', message: 'Stopped.' };
    const first = await fixtures.createExecution();
    await queue.takeNext();
    expect(await queue.finish(first.id, { status: 'stopped', failure, result: null })).toBe('failed');
    const second = await fixtures.createExecution();
    await queue.takeNext();
    await fixtures.requestCancel(second.id);
    expect(await queue.finish(second.id, { status: 'stopped', failure, result: null })).toBe('cancelled');
  });
});
