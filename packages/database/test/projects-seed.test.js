// The sample-projects seed (issue #19): valid against the contract,
// repeatable, and never overwriting edits made after the first run.
import { createProjectInputSchema, projectSchema } from '@devpilot/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbClient, SAMPLE_PROJECT_IDS, SAMPLE_PROJECTS } from '../src/index.js';
import { projectsSeed } from '../src/seed/projects.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const OWNER_ID = '5eed0000-0000-4000-8000-000000000001';
const EDITABLE = ['name', 'description', 'techStack', 'repositoryUrl', 'instructions'];
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

describe('sample projects', () => {
  it('has 3–4 projects with unique fixed IDs, at least one archived', () => {
    expect(SAMPLE_PROJECTS.length).toBeGreaterThanOrEqual(3);
    expect(SAMPLE_PROJECTS.length).toBeLessThanOrEqual(4);
    expect(new Set(SAMPLE_PROJECTS.map((p) => p.id))).toEqual(new Set(Object.values(SAMPLE_PROJECT_IDS)));
    expect(SAMPLE_PROJECTS.some((p) => p.status === 'archived')).toBe(true);
    expect(SAMPLE_PROJECTS.some((p) => p.status === 'active')).toBe(true);
  });

  it.each(SAMPLE_PROJECTS.map((p) => [p.name, p]))('%s is already a normalized create payload', (_name, project) => {
    const input = pick(project, EDITABLE);
    expect(createProjectInputSchema.parse(input)).toEqual(input);
  });

  it.each(SAMPLE_PROJECTS.map((p) => [p.name, p]))('%s maps to a valid Project DTO', (_name, project) => {
    const now = '2026-12-14T00:00:00.000Z';
    const dto = {
      ...project,
      createdAt: now,
      updatedAt: now,
      archivedAt: project.archivedAt?.toISOString() ?? null,
    };
    expect(projectSchema.parse(dto)).toEqual(dto);
  });

  it('marks every record as a sample', () => {
    for (const project of SAMPLE_PROJECTS) expect(project.description).toMatch(/^Sample project\./);
  });
});

const url = getTestDatabaseUrl();

describe.skipIf(!url)('projects seed against the test database', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  const ids = Object.values(SAMPLE_PROJECT_IDS);
  const readAll = () => db.project.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });

  beforeAll(() => db.project.deleteMany({ where: { id: { in: ids } } }));
  afterAll(async () => {
    await db?.project.deleteMany({ where: { id: { in: ids } } });
    await db?.$disconnect();
  });

  it('creates every sample project for the owner', async () => {
    await projectsSeed.run(db, { ownerId: OWNER_ID });
    const rows = await readAll();
    expect(rows).toHaveLength(SAMPLE_PROJECTS.length);
    for (const row of rows) {
      const sample = SAMPLE_PROJECTS.find((p) => p.id === row.id);
      expect(row).toMatchObject({ ...sample, ownerId: OWNER_ID });
    }
  });

  it('is repeatable and keeps edits made after the first run', async () => {
    await db.project.update({ where: { id: SAMPLE_PROJECT_IDS.devpilot }, data: { name: 'Renamed' } });
    const before = await readAll();
    await projectsSeed.run(db, { ownerId: OWNER_ID });
    expect(await readAll()).toEqual(before);
    expect(before.find((p) => p.id === SAMPLE_PROJECT_IDS.devpilot).name).toBe('Renamed');
  });
});
