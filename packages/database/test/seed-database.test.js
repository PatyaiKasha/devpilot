// The seeds against the test database, in one file so they run in order: the
// sample tasks and knowledge documents reference the sample projects and the
// sample models the sample providers (fixed IDs, RESTRICT foreign keys), so parallel files seeding or
// deleting them would race. Each seed is checked
// for its records, repeatability, and keeping edits made after the first run.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDbClient,
  runSeeds,
  SAMPLE_AI_MODEL_IDS,
  SAMPLE_AI_MODELS,
  SAMPLE_AI_PROVIDER_IDS,
  SAMPLE_AI_PROVIDERS,
  SAMPLE_AI_TOOL_IDS,
  SAMPLE_AI_TOOLS,
  SAMPLE_KNOWLEDGE_DOCUMENT_IDS,
  SAMPLE_KNOWLEDGE_DOCUMENTS,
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
  const toolIds = Object.values(SAMPLE_AI_TOOL_IDS);
  const providerIds = Object.values(SAMPLE_AI_PROVIDER_IDS);
  const modelIds = Object.values(SAMPLE_AI_MODEL_IDS);
  const documentIds = Object.values(SAMPLE_KNOWLEDGE_DOCUMENT_IDS);

  const readProjects = () => db.project.findMany({ where: { id: { in: projectIds } }, orderBy: { id: 'asc' } });
  const readTasks = () => db.task.findMany({ where: { id: { in: taskIds } }, orderBy: { id: 'asc' } });
  const readTools = () => db.aiTool.findMany({ where: { id: { in: toolIds } }, orderBy: { id: 'asc' } });
  const readProviders = () => db.aiProvider.findMany({ where: { id: { in: providerIds } }, orderBy: { id: 'asc' } });
  const readModels = () => db.aiModel.findMany({ where: { id: { in: modelIds } }, orderBy: { id: 'asc' } });
  const readDocuments = () => db.knowledgeDocument.findMany({ where: { id: { in: documentIds } }, orderBy: { id: 'asc' } });
  const readAll = async () => ({
    projects: await readProjects(),
    tasks: await readTasks(),
    tools: await readTools(),
    providers: await readProviders(),
    models: await readModels(),
    documents: await readDocuments(),
  });
  const runAll = () => runSeeds(db, seeds, { log: () => {}, ownerId: OWNER_ID });

  // Referencing records first: what they reference cannot be deleted before them.
  const cleanUp = async () => {
    await db.task.deleteMany({ where: { id: { in: taskIds } } });
    await db.knowledgeDocument.deleteMany({ where: { id: { in: documentIds } } });
    await db.project.deleteMany({ where: { id: { in: projectIds } } });
    await db.aiModel.deleteMany({ where: { id: { in: modelIds } } });
    await db.aiProvider.deleteMany({ where: { id: { in: providerIds } } });
    await db.aiTool.deleteMany({ where: { id: { in: toolIds } } });
  };

  beforeAll(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  it('creates every sample record for the owner', async () => {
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

    for (const [rows, samples] of [
      [await readTools(), SAMPLE_AI_TOOLS],
      [await readProviders(), SAMPLE_AI_PROVIDERS],
      [await readModels(), SAMPLE_AI_MODELS],
      [await readDocuments(), SAMPLE_KNOWLEDGE_DOCUMENTS],
    ]) {
      expect(rows).toHaveLength(samples.length);
      for (const row of rows) expect(row).toMatchObject({ ...samples.find((s) => s.id === row.id), ownerId: OWNER_ID });
    }
  });

  it('is repeatable and keeps edits made after the first run', async () => {
    await db.project.update({ where: { id: SAMPLE_PROJECT_IDS.devpilot }, data: { name: 'Renamed' } });
    await db.task.update({ where: { id: SAMPLE_TASK_IDS.reviewRoadmap }, data: { status: 'done' } });
    await db.aiTool.update({ where: { id: SAMPLE_AI_TOOL_IDS.warp }, data: { isEnabled: true } });
    await db.knowledgeDocument.update({
      where: { id: SAMPLE_KNOWLEDGE_DOCUMENT_IDS.codingRules },
      data: { content: 'Edited.', tags: ['edited'] },
    });
    await db.aiModel.update({
      where: { id: SAMPLE_AI_MODEL_IDS.claudeSonnet },
      data: { isPreferred: true, inputPricePerMillion: '3.5' },
    });
    const before = await readAll();

    await runAll();

    expect(await readAll()).toEqual(before);
    expect(before.projects.find((p) => p.id === SAMPLE_PROJECT_IDS.devpilot).name).toBe('Renamed');
    expect(before.tasks.find((t) => t.id === SAMPLE_TASK_IDS.reviewRoadmap).status).toBe('done');
    expect(before.documents.find((d) => d.id === SAMPLE_KNOWLEDGE_DOCUMENT_IDS.codingRules))
      .toMatchObject({ content: 'Edited.', tags: ['edited'] });
    expect(before.tools.find((t) => t.id === SAMPLE_AI_TOOL_IDS.warp).isEnabled).toBe(true);
    const sonnet = before.models.find((m) => m.id === SAMPLE_AI_MODEL_IDS.claudeSonnet);
    expect({ isPreferred: sonnet.isPreferred, price: sonnet.inputPricePerMillion.toFixed(1) }).toEqual({ isPreferred: true, price: '3.5' });
  });
});
