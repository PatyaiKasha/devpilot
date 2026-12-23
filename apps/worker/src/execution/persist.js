import { setTimeout as sleep } from 'node:timers/promises';

const ATTEMPTS = 5;

/** Repeats a write of an outcome: the database may be away for a moment, and an unfinished row would block the queue. */
export async function persist(write) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await sleep(attempt * 200);
    }
  }
}
