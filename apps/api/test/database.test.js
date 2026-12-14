// The database plugin: `app.db`, the readiness check and disconnect on close.
import { createDbClient } from '@devpilot/database';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

let app;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('database plugin', () => {
  it('reports not ready, without details, when PostgreSQL is unreachable', async () => {
    // Port 1 on loopback: the connection is refused at once.
    const db = createDbClient({ connectionString: 'postgresql://devpilot:devpilot@127.0.0.1:1/devpilot_test' });
    app = await createTestApp({ db });
    const response = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable' });
  });

  it('exposes the client as app.db and disconnects it on close', async () => {
    const db = { $disconnect: vi.fn(async () => {}), $queryRaw: vi.fn() };
    app = await createTestApp({ db });
    expect(app.db).toBe(db);
    await app.close();
    app = undefined;
    expect(db.$disconnect).toHaveBeenCalledOnce();
  });

  it.skipIf(!TEST_DATABASE_URL)('reports ready against the test database', async () => {
    app = await createTestApp();
    const response = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(response.statusCode).toBe(200);
  });
});
