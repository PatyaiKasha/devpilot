// The `projects` table (architecture §8.1, §8.3) against the test database:
// columns, defaults, CHECK constraints and the owner-scoped index.
import { PROJECT_STATUSES } from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owner, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000001';

describe.skipIf(!url)('projects table', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;

  beforeEach(() => db.project.deleteMany({ where: { ownerId: OWNER_ID } }));
  afterAll(async () => {
    await db?.project.deleteMany({ where: { ownerId: OWNER_ID } });
    await db?.$disconnect();
  });

  const create = (data) => db.project.create({ data: { ownerId: OWNER_ID, name: 'Sample', ...data } });

  it('creates an active project with server defaults', async () => {
    const project = await create({});
    expect(project).toMatchObject({
      id: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
      ownerId: OWNER_ID,
      status: 'active',
      techStack: [],
      description: null,
      repositoryUrl: null,
      instructions: null,
      archivedAt: null,
    });
    expect(project.createdAt).toBeInstanceOf(Date);
    expect(project.updatedAt).toBeInstanceOf(Date);
  });

  it('stores a full project and an archived one', async () => {
    const archivedAt = new Date('2026-12-01T09:00:00.000Z');
    const project = await create({
      description: 'd',
      techStack: ['Node.js', 'PostgreSQL'],
      repositoryUrl: 'https://example.com/repo',
      instructions: 'i',
      status: 'archived',
      archivedAt,
    });
    expect(project).toMatchObject({ techStack: ['Node.js', 'PostgreSQL'], status: 'archived', archivedAt });
  });

  it('allows exactly the contract statuses (CHECK matches PROJECT_STATUSES)', async () => {
    const [{ definition }] = await db.$queryRaw`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = 'projects'::regclass AND conname = 'projects_status_check'`;
    const allowed = [...definition.matchAll(/'([^']+)'::/g)].map((m) => m[1]);
    expect(allowed.toSorted()).toEqual([...PROJECT_STATUSES].toSorted());
    await expect(create({ status: 'deleted' })).rejects.toThrow(/projects_status_check/);
  });

  it('keeps status and archived_at in step', async () => {
    await expect(create({ status: 'archived' })).rejects.toThrow(/projects_archived_at_check/);
    await expect(create({ archivedAt: new Date() })).rejects.toThrow(/projects_archived_at_check/);
    const project = await create({});
    await expect(db.project.update({ where: { id: project.id }, data: { status: 'archived' } }))
      .rejects.toThrow(/projects_archived_at_check/);
  });

  it('never stores a null tech stack', async () => {
    const project = await create({});
    await expect(db.$executeRaw`UPDATE projects SET tech_stack = NULL WHERE id = ${project.id}::uuid`)
      .rejects.toThrow(/projects_tech_stack_check/);
  });

  it('limits name to 100 characters', async () => {
    await expect(create({ name: 'x'.repeat(100) })).resolves.toBeTruthy();
    await expect(create({ name: 'x'.repeat(101) })).rejects.toThrow();
  });

  it('requires owner_id and has no name uniqueness', async () => {
    await expect(db.$executeRaw`INSERT INTO projects (id, name, updated_at) VALUES (gen_random_uuid(), 'n', now())`)
      .rejects.toThrow(/owner_id/);
    await create({ name: 'Same' });
    await expect(create({ name: 'Same' })).resolves.toBeTruthy();
  });

  it('has the (owner_id, status, updated_at) index', async () => {
    const rows = await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = 'projects'`;
    expect(rows.map((r) => r.indexdef)).toContainEqual(
      expect.stringContaining('(owner_id, status, updated_at)'),
    );
  });
});
