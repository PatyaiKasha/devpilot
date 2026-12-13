import { afterAll, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

describe('createDbClient', () => {
  it('fails fast without a connection string', () => {
    expect(() => createDbClient({ connectionString: '' })).toThrow(/DATABASE_URL/);
  });
});

const url = getTestDatabaseUrl();

describe.skipIf(!url)('createDbClient against the test database', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  afterAll(() => db?.$disconnect());

  it('connects and runs a query', async () => {
    const [row] = await db.$queryRaw`SELECT 1::int AS ok, current_database() AS name`;
    expect(row).toEqual({ ok: 1, name: expect.stringMatching(/_test$/) });
  });

  it('runs on PostgreSQL 17 or newer', async () => {
    const [{ server_version_num: version }] = await db.$queryRaw`SHOW server_version_num`;
    expect(Number(version)).toBeGreaterThanOrEqual(170_000);
  });

  it('has the migrations applied by the reset (migration history table exists)', async () => {
    const [{ exists }] = await db.$queryRaw`SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists`;
    expect(exists).toBe(true);
  });

  it('generates UUIDs in the database (gen_random_uuid, ADR-001)', async () => {
    const [{ id }] = await db.$queryRaw`SELECT gen_random_uuid()::text AS id`;
    expect(id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  });
});
