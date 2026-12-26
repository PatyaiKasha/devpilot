// The `tasks` table (architecture §8.1, §8.3) against the test database:
// columns, defaults, CHECK constraints, the RESTRICT foreign key and indexes.
import { TASK_PRIORITIES, TASK_STATUSES } from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owner, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000002';

describe.skipIf(!url)('tasks table', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;

  const cleanUp = async () => {
    await db.task.deleteMany({ where: { ownerId: OWNER_ID } });
    await db.project.deleteMany({ where: { ownerId: OWNER_ID } });
  };
  beforeEach(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const create = (data) => db.task.create({ data: { ownerId: OWNER_ID, title: 'Sample', position: 1000, ...data } });
  const createProject = () => db.project.create({ data: { ownerId: OWNER_ID, name: 'Project' } });

  /** The values a CHECK constraint lists, read from the catalog. */
  async function checkValues(name) {
    const [{ definition }] = await db.$queryRaw`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = 'tasks'::regclass AND conname = ${name}`;
    return [...definition.matchAll(/'([^']+)'::/g)].map((m) => m[1]);
  }

  it('creates a global todo task with server defaults', async () => {
    const task = await create({});
    expect(task).toMatchObject({
      id: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
      ownerId: OWNER_ID,
      projectId: null,
      status: 'todo',
      priority: 'medium',
      description: null,
      dueDate: null,
      labels: [],
      position: 1000,
      archivedAt: null,
    });
    expect(task.createdAt).toBeInstanceOf(Date);
    expect(task.updatedAt).toBeInstanceOf(Date);
  });

  it('stores a full project task, a fractional position and an archived task', async () => {
    const project = await createProject();
    const archivedAt = new Date('2026-12-10T09:00:00.000Z');
    const task = await create({
      projectId: project.id,
      description: 'd',
      status: 'done',
      priority: 'urgent',
      dueDate: new Date('2026-12-20T00:00:00.000Z'),
      labels: ['backend', 'api'],
      position: 1500.5,
      archivedAt,
    });
    expect(task).toMatchObject({ projectId: project.id, labels: ['backend', 'api'], position: 1500.5, archivedAt });
  });

  it('stores the address of a Jira issue, and no other address', async () => {
    const jiraUrl = 'https://example.atlassian.net/browse/ABC-123';
    expect((await create({ jiraUrl })).jiraUrl).toBe(jiraUrl);
    expect((await create({})).jiraUrl).toBeNull();
    for (const wrong of ['https://example.org/browse/ABC-1', 'javascript:alert(1)', `${jiraUrl}\nx`, '']) {
      await expect(create({ jiraUrl: wrong })).rejects.toThrow(/tasks_jira_url_check/);
    }
  });

  it('stores dueDate as a date without a time or timezone shift', async () => {
    const task = await create({ dueDate: new Date('2026-12-20T00:00:00.000Z') });
    const [{ due }] = await db.$queryRaw`SELECT due_date::text AS due FROM tasks WHERE id = ${task.id}::uuid`;
    expect(due).toBe('2026-12-20');
    const [{ type }] = await db.$queryRaw`
      SELECT data_type AS type FROM information_schema.columns WHERE table_name = 'tasks' AND column_name = 'due_date'`;
    expect(type).toBe('date');
  });

  it('allows exactly the contract statuses (CHECK matches TASK_STATUSES)', async () => {
    expect((await checkValues('tasks_status_check')).toSorted()).toEqual([...TASK_STATUSES].toSorted());
    await expect(create({ status: 'archived' })).rejects.toThrow(/tasks_status_check/);
  });

  it('allows exactly the contract priorities (CHECK matches TASK_PRIORITIES)', async () => {
    expect((await checkValues('tasks_priority_check')).toSorted()).toEqual([...TASK_PRIORITIES].toSorted());
    await expect(create({ priority: 'critical' })).rejects.toThrow(/tasks_priority_check/);
  });

  it('never stores null labels', async () => {
    const task = await create({});
    await expect(db.$executeRaw`UPDATE tasks SET labels = NULL WHERE id = ${task.id}::uuid`)
      .rejects.toThrow(/tasks_labels_check/);
  });

  it('requires owner_id and position, and limits title to 200 characters', async () => {
    await expect(db.$executeRaw`INSERT INTO tasks (id, title, position, updated_at) VALUES (gen_random_uuid(), 't', 1000, now())`)
      .rejects.toThrow(/owner_id/);
    await expect(db.$executeRaw`
      INSERT INTO tasks (id, owner_id, title, updated_at) VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 't', now())`)
      .rejects.toThrow(/position/);
    await expect(create({ title: 'x'.repeat(200) })).resolves.toBeTruthy();
    await expect(create({ title: 'x'.repeat(201) })).rejects.toThrow();
  });

  it('rejects an unknown project', async () => {
    await expect(create({ projectId: '7ab1e000-0000-4000-8000-0000000000ff' })).rejects.toThrow(/tasks_project_id_fkey/);
  });

  it('refuses to delete a project that has tasks (RESTRICT)', async () => {
    const project = await createProject();
    await create({ projectId: project.id });
    await expect(db.project.delete({ where: { id: project.id } })).rejects.toThrow();
    expect(await db.project.findUnique({ where: { id: project.id } })).not.toBeNull();
  });

  it('keeps tasks when their project is archived', async () => {
    const project = await createProject();
    const task = await create({ projectId: project.id });
    await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
    expect(await db.task.findUnique({ where: { id: task.id } })).toMatchObject({ projectId: project.id, archivedAt: null });
  });

  it('has the list, project/position and foreign-key indexes', async () => {
    const rows = await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = 'tasks'`;
    const definitions = rows.map((r) => r.indexdef);
    for (const columns of ['(owner_id, archived_at, updated_at)', '(owner_id, project_id, "position")', '(project_id)']) {
      expect(definitions).toContainEqual(expect.stringContaining(columns));
    }
  });
});
