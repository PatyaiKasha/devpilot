import { workerLockName } from '@devpilot/api/shared';
import pg from 'pg';

/**
 * The lock that makes this the only worker of a database and owner. It is a
 * PostgreSQL session lock, so it goes away with the process, however it ends.
 * Returns null when another worker holds it.
 *
 * @param {{ databaseUrl: string, ownerId: string, onLost: () => void }} options `onLost`: the connection
 *   ended, so another worker may start now and this one must stop.
 */
export async function acquireWorkerLock({ databaseUrl, ownerId, onLost }) {
  const client = new pg.Client({ connectionString: databaseUrl, keepAlive: true, application_name: 'devpilot-worker' });
  let isReleased = false;
  let isHeld = false;
  const lost = () => {
    if (isHeld && !isReleased) onLost();
    isReleased = true;
  };
  client.on('error', lost);
  client.on('end', lost);
  await client.connect();
  const release = async () => {
    isReleased = true;
    await client.end();
  };
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [
      workerLockName(ownerId),
    ]);
    isHeld = rows[0].locked;
  } catch (error) {
    await release();
    throw error;
  }
  if (isHeld) return { release };
  await release();
  return null;
}
