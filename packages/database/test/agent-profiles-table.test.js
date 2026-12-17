// The `agent_profiles`, `agent_profile_projects` and
// `agent_profile_knowledge_documents` tables (architecture §8.1–§8.3) against
// the test database: columns, defaults, the CHECK constraint, foreign keys
// (RESTRICT toward referenced records, CASCADE from the profile to its
// reference rows) and indexes.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owner, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000006';
const UNKNOWN_ID = '7ab1e000-0000-4000-8000-0000000000ff';

describe.skipIf(!url)('agent profile tables', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  const owner = { ownerId: OWNER_ID };

  // Profiles first: their reference rows go with them (CASCADE), and those
  // rows RESTRICT the projects, documents, tools and models they point at.
  const cleanUp = async () => {
    await db.agentProfile.deleteMany({ where: owner });
    await db.knowledgeDocument.deleteMany({ where: owner });
    await db.project.deleteMany({ where: owner });
    await db.aiModel.deleteMany({ where: owner });
    await db.aiProvider.deleteMany({ where: owner });
    await db.aiTool.deleteMany({ where: owner });
  };
  beforeEach(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const create = (data) =>
    db.agentProfile.create({
      data: { ownerId: OWNER_ID, name: 'Reviewer', role: 'reviewer', instructions: 'Review.', ...data },
    });
  const createProject = () => db.project.create({ data: { ...owner, name: 'Project' } });
  const createDocument = () =>
    db.knowledgeDocument.create({ data: { ...owner, title: 'Doc', category: 'notes', content: '# Doc' } });
  const createTool = () => db.aiTool.create({ data: { ...owner, name: 'Tool', category: 'ide' } });
  async function createModel() {
    const provider = await db.aiProvider.create({ data: { ...owner, name: 'Provider' } });
    return db.aiModel.create({ data: { ...owner, providerId: provider.id, name: 'Model' } });
  }
  const columns = async (table) =>
    (
      await db.$queryRaw`SELECT column_name AS name FROM information_schema.columns WHERE table_name = ${table}`
    ).map((row) => row.name).toSorted();
  const indexes = async (table) =>
    (await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = ${table}`).map((row) => row.indexdef);

  it('creates a profile with server defaults: no preferences, no references, enabled', async () => {
    const profile = await create({});
    expect(profile).toMatchObject({
      id: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
      ownerId: OWNER_ID,
      description: null,
      preferredToolId: null,
      preferredModelId: null,
      capabilities: [],
      isEnabled: true,
    });
    expect(profile.createdAt).toBeInstanceOf(Date);
    expect(profile.updatedAt).toBeInstanceOf(Date);
  });

  it('stores every field, with project and document references', async () => {
    const [tool, model, project, document] = [await createTool(), await createModel(), await createProject(), await createDocument()];
    const profile = await create({
      description: 'Reviews changes.',
      instructions: 'x'.repeat(20_000),
      preferredToolId: tool.id,
      preferredModelId: model.id,
      capabilities: ['code_review', 'testing'],
      isEnabled: false,
      projects: { create: [{ projectId: project.id }] },
      knowledgeDocuments: { create: [{ knowledgeDocumentId: document.id }] },
    });
    const stored = await db.agentProfile.findUnique({
      where: { id: profile.id },
      include: { projects: true, knowledgeDocuments: true },
    });
    expect(stored).toMatchObject({
      preferredToolId: tool.id,
      preferredModelId: model.id,
      capabilities: ['code_review', 'testing'],
      isEnabled: false,
      projects: [{ agentProfileId: profile.id, projectId: project.id }],
      knowledgeDocuments: [{ agentProfileId: profile.id, knowledgeDocumentId: document.id }],
    });
    expect(stored.instructions).toHaveLength(20_000);
  });

  it('has exactly the architecture columns: no status, archive or configuration', async () => {
    expect(await columns('agent_profiles')).toEqual([
      'capabilities',
      'created_at',
      'description',
      'id',
      'instructions',
      'is_enabled',
      'name',
      'owner_id',
      'preferred_model_id',
      'preferred_tool_id',
      'role',
      'updated_at',
    ]);
    expect(await columns('agent_profile_projects')).toEqual(['agent_profile_id', 'project_id']);
    expect(await columns('agent_profile_knowledge_documents')).toEqual(['agent_profile_id', 'knowledge_document_id']);
  });

  it('never stores null capabilities', async () => {
    const profile = await create({});
    await expect(db.$executeRaw`UPDATE agent_profiles SET capabilities = NULL WHERE id = ${profile.id}::uuid`)
      .rejects.toThrow(/agent_profiles_capabilities_check/);
  });

  it('requires owner_id, role and instructions, and limits name to 100 and role to 80 characters', async () => {
    await expect(db.$executeRaw`
      INSERT INTO agent_profiles (id, name, role, instructions, updated_at)
      VALUES (gen_random_uuid(), 'n', 'r', 'i', now())`).rejects.toThrow(/owner_id/);
    await expect(db.$executeRaw`
      INSERT INTO agent_profiles (id, owner_id, name, instructions, updated_at)
      VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 'n', 'i', now())`).rejects.toThrow(/role/);
    await expect(db.$executeRaw`
      INSERT INTO agent_profiles (id, owner_id, name, role, updated_at)
      VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 'n', 'r', now())`).rejects.toThrow(/instructions/);
    await expect(create({ name: 'x'.repeat(100), role: 'x'.repeat(80) })).resolves.toBeTruthy();
    await expect(create({ name: 'x'.repeat(101) })).rejects.toThrow();
    await expect(create({ role: 'x'.repeat(81) })).rejects.toThrow();
  });

  it.each([
    ['tool', { preferredToolId: UNKNOWN_ID }, /agent_profiles_preferred_tool_id_fkey/],
    ['model', { preferredModelId: UNKNOWN_ID }, /agent_profiles_preferred_model_id_fkey/],
    ['project', { projects: { create: [{ projectId: UNKNOWN_ID }] } }, /agent_profile_projects_project_id_fkey/],
    [
      'knowledge document',
      { knowledgeDocuments: { create: [{ knowledgeDocumentId: UNKNOWN_ID }] } },
      /agent_profile_knowledge_documents_knowledge_document_id_fkey/,
    ],
  ])('rejects an unknown %s', async (_case, data, constraint) => {
    await expect(create(data)).rejects.toThrow(constraint);
    expect(await db.agentProfile.count({ where: owner })).toBe(0);
  });

  it('stores each project and document reference once per profile (primary keys)', async () => {
    const [project, document] = [await createProject(), await createDocument()];
    const profile = await create({});
    await db.agentProfileProject.create({ data: { agentProfileId: profile.id, projectId: project.id } });
    await expect(db.agentProfileProject.create({ data: { agentProfileId: profile.id, projectId: project.id } }))
      .rejects.toThrow();
    await db.agentProfileKnowledgeDocument.create({ data: { agentProfileId: profile.id, knowledgeDocumentId: document.id } });
    await expect(
      db.agentProfileKnowledgeDocument.create({ data: { agentProfileId: profile.id, knowledgeDocumentId: document.id } }),
    ).rejects.toThrow();
  });

  it('refuses to delete a referenced tool, model, project or document (RESTRICT)', async () => {
    const [tool, model, project, document] = [await createTool(), await createModel(), await createProject(), await createDocument()];
    await create({
      preferredToolId: tool.id,
      preferredModelId: model.id,
      projects: { create: [{ projectId: project.id }] },
      knowledgeDocuments: { create: [{ knowledgeDocumentId: document.id }] },
    });
    await expect(db.aiTool.delete({ where: { id: tool.id } })).rejects.toThrow();
    await expect(db.aiModel.delete({ where: { id: model.id } })).rejects.toThrow();
    await expect(db.project.delete({ where: { id: project.id } })).rejects.toThrow();
    await expect(db.knowledgeDocument.delete({ where: { id: document.id } })).rejects.toThrow();
  });

  it('deletes the reference rows with their profile (CASCADE), never the referenced records', async () => {
    const [project, document] = [await createProject(), await createDocument()];
    const profile = await create({
      projects: { create: [{ projectId: project.id }] },
      knowledgeDocuments: { create: [{ knowledgeDocumentId: document.id }] },
    });
    await db.agentProfile.delete({ where: { id: profile.id } });
    expect(await db.agentProfileProject.count({ where: { agentProfileId: profile.id } })).toBe(0);
    expect(await db.agentProfileKnowledgeDocument.count({ where: { agentProfileId: profile.id } })).toBe(0);
    expect(await db.project.findUnique({ where: { id: project.id } })).not.toBeNull();
    expect(await db.knowledgeDocument.findUnique({ where: { id: document.id } })).not.toBeNull();
  });

  it('keeps references when the project or document is archived (G-08)', async () => {
    const [project, document] = [await createProject(), await createDocument()];
    const profile = await create({
      projects: { create: [{ projectId: project.id }] },
      knowledgeDocuments: { create: [{ knowledgeDocumentId: document.id }] },
    });
    const archivedAt = new Date();
    await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt } });
    await db.knowledgeDocument.update({ where: { id: document.id }, data: { archivedAt } });
    const stored = await db.agentProfile.findUnique({
      where: { id: profile.id },
      include: { projects: true, knowledgeDocuments: true },
    });
    expect(stored.projects.map((row) => row.projectId)).toEqual([project.id]);
    expect(stored.knowledgeDocuments.map((row) => row.knowledgeDocumentId)).toEqual([document.id]);
  });

  it('replaces a whole reference set in one nested update', async () => {
    const [first, second] = [await createProject(), await createProject()];
    const profile = await create({ projects: { create: [{ projectId: first.id }] } });
    await db.agentProfile.update({
      where: { id: profile.id },
      data: { projects: { deleteMany: {}, create: [{ projectId: second.id }] } },
    });
    const rows = await db.agentProfileProject.findMany({ where: { agentProfileId: profile.id } });
    expect(rows.map((row) => row.projectId)).toEqual([second.id]);
  });

  it('has the list and foreign-key indexes', async () => {
    const profileIndexes = await indexes('agent_profiles');
    for (const columns of ['(owner_id, updated_at)', '(preferred_tool_id)', '(preferred_model_id)']) {
      expect(profileIndexes).toContainEqual(expect.stringContaining(columns));
    }
    expect(await indexes('agent_profile_projects')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('(agent_profile_id, project_id)'),
        expect.stringContaining('(project_id)'),
      ]),
    );
    expect(await indexes('agent_profile_knowledge_documents')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('(agent_profile_id, knowledge_document_id)'),
        expect.stringContaining('(knowledge_document_id)'),
      ]),
    );
  });
});
