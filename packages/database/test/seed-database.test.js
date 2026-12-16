// The seeds against the test database, in one file so they run in order: the
// sample tasks reference the sample projects (fixed IDs, RESTRICT foreign key),
// so parallel files seeding or deleting them would race. Each seed is checked
// for its records, repeatability, and keeping edits made after the first run.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDbClient,
  runSeeds,
  SAMPLE_PROJECT_IDS,
  SAMPLE_PROJECTS,
  SAMPLE_TASK_IDS,
  SAMPLE_TASKS,
  seeds,
} from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
const OWNER_ID = '5eed0000-0000-4000-8000-000000000001';

describe.skipIf(!url)('seeds against the test database', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  const projectIds = Object.values(SAMPLE_PROJECT_IDS);
  const taskIds = Object.values(SAMPLE_TASK_IDS);

  const readProjects = () => db.project.findMany({ where: { id: { in: projectIds } }, orderBy: { id: 'asc' } });
  const readTasks = () => db.task.findMany({ where: { id: { in: taskIds } }, orderBy: { id: 'asc' } });
  const runAll = () => runSeeds(db, seeds, { log: () => {}, ownerId: OWNER_ID });

  // Tasks first: the projects they reference cannot be deleted before them.
  const cleanUp = async () => {
    await db.task.deleteMany({ where: { id: { in: taskIds } } });
    await db.project.deleteMany({ where: { id: { in: projectIds } } });
  };

  beforeAll(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  it('creates every sample project and task for the owner', async () => {
    await runAll();

    const projects = await readProjects();
    expect(projects).toHaveLength(SAMPLE_PROJECTS.length);
    for (const row of projects) {
      expect(row).toMatchObject({ ...SAMPLE_PROJECTS.find((p) => p.id === row.id), ownerId: OWNER_ID });
    }

    const tasks = await readTasks();
    expect(tasks).toHaveLength(SAMPLE_TASKS.length);
    for (const row of tasks) {
      // DATE columns come back as UTC midnight: compare the date-only value.
      const stored = { ...row, dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null };
      expect(stored).toMatchObject({ ...SAMPLE_TASKS.find((t) => t.id === row.id), ownerId: OWNER_ID });
    }
  });

  it('is repeatable and keeps edits made after the first run', async () => {
    await db.project.update({ where: { id: SAMPLE_PROJECT_IDS.devpilot }, data: { name: 'Renamed' } });
    await db.task.update({ where: { id: SAMPLE_TASK_IDS.reviewRoadmap }, data: { status: 'done' } });
    const before = { projects: await readProjects(), tasks: await readTasks() };

    await runAll();

    expect({ projects: await readProjects(), tasks: await readTasks() }).toEqual(before);
    expect(before.projects.find((p) => p.id === SAMPLE_PROJECT_IDS.devpilot).name).toBe('Renamed');
    expect(before.tasks.find((t) => t.id === SAMPLE_TASK_IDS.reviewRoadmap).status).toBe('done');
  });
});
