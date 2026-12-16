// The `knowledge_documents` table (architecture §8.1, §8.3) against the test
// database: columns, defaults, CHECK constraints, the RESTRICT foreign key
// and indexes.
import { KNOWLEDGE_CATEGORIES } from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owner, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000005';

describe.skipIf(!url)('knowledge_documents table', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;

  const cleanUp = async () => {
    await db.knowledgeDocument.deleteMany({ where: { ownerId: OWNER_ID } });
    await db.project.deleteMany({ where: { ownerId: OWNER_ID } });
  };
  beforeEach(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const create = (data) =>
    db.knowledgeDocument.create({ data: { ownerId: OWNER_ID, title: 'Doc', category: 'notes', content: '# Doc', ...data } });
  const createProject = () => db.project.create({ data: { ownerId: OWNER_ID, name: 'Project' } });

  /** The values a CHECK constraint lists, read from the catalog. */
  async function checkValues(name) {
    const [{ definition }] = await db.$queryRaw`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = 'knowledge_documents'::regclass AND conname = ${name}`;
    return [...definition.matchAll(/'([^']+)'::/g)].map((m) => m[1]);
  }

  it('creates a global document with server defaults', async () => {
    const document = await create({});
    expect(document).toMatchObject({
      id: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
      ownerId: OWNER_ID,
      projectId: null,
      tags: [],
      archivedAt: null,
    });
    expect(document.createdAt).toBeInstanceOf(Date);
    expect(document.updatedAt).toBeInstanceOf(Date);
  });

  it('stores a project document, Markdown source as-is, and an archived document', async () => {
    const project = await createProject();
    const content = '## Title\n\n<script>alert(1)</script>\n\n```js\nconst a = 1;\n```';
    const archivedAt = new Date('2026-12-10T09:00:00.000Z');
    const document = await create({ projectId: project.id, content, tags: ['a', 'b'], archivedAt });
    expect(document).toMatchObject({ projectId: project.id, content, tags: ['a', 'b'], archivedAt });
  });

  it('stores 100,000 characters of content', async () => {
    const document = await create({ content: 'x'.repeat(100_000) });
    expect(document.content).toHaveLength(100_000);
  });

  it('has no scope column: scope is derived from project_id', async () => {
    const rows = await db.$queryRaw`
      SELECT column_name AS name FROM information_schema.columns WHERE table_name = 'knowledge_documents'`;
    expect(rows.map((r) => r.name).toSorted()).toEqual(
      ['archived_at', 'category', 'content', 'created_at', 'id', 'owner_id', 'project_id', 'tags', 'title', 'updated_at'],
    );
  });

  it('allows exactly the contract categories (CHECK matches KNOWLEDGE_CATEGORIES)', async () => {
    expect((await checkValues('knowledge_documents_category_check')).toSorted()).toEqual([...KNOWLEDGE_CATEGORIES].toSorted());
    await expect(create({ category: 'wiki' })).rejects.toThrow(/knowledge_documents_category_check/);
  });

  it('never stores null tags', async () => {
    const document = await create({});
    await expect(db.$executeRaw`UPDATE knowledge_documents SET tags = NULL WHERE id = ${document.id}::uuid`)
      .rejects.toThrow(/knowledge_documents_tags_check/);
  });

  it('requires owner_id, category and content, and limits title to 200 characters', async () => {
    await expect(db.$executeRaw`
      INSERT INTO knowledge_documents (id, title, category, content, updated_at)
      VALUES (gen_random_uuid(), 't', 'notes', 'c', now())`).rejects.toThrow(/owner_id/);
    await expect(db.$executeRaw`
      INSERT INTO knowledge_documents (id, owner_id, title, content, updated_at)
      VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 't', 'c', now())`).rejects.toThrow(/category/);
    await expect(db.$executeRaw`
      INSERT INTO knowledge_documents (id, owner_id, title, category, updated_at)
      VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 't', 'notes', now())`).rejects.toThrow(/content/);
    await expect(create({ title: 'x'.repeat(200) })).resolves.toBeTruthy();
    await expect(create({ title: 'x'.repeat(201) })).rejects.toThrow();
  });

  it('rejects an unknown project', async () => {
    await expect(create({ projectId: '7ab1e000-0000-4000-8000-0000000000ff' }))
      .rejects.toThrow(/knowledge_documents_project_id_fkey/);
  });

  it('refuses to delete a project that has documents (RESTRICT)', async () => {
    const project = await createProject();
    await create({ projectId: project.id });
    await expect(db.project.delete({ where: { id: project.id } })).rejects.toThrow();
    expect(await db.project.findUnique({ where: { id: project.id } })).not.toBeNull();
  });

  it('keeps documents when their project is archived', async () => {
    const project = await createProject();
    const document = await create({ projectId: project.id });
    await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
    expect(await db.knowledgeDocument.findUnique({ where: { id: document.id } }))
      .toMatchObject({ projectId: project.id, archivedAt: null });
  });

  it('has the project-filter, list and foreign-key indexes', async () => {
    const rows = await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = 'knowledge_documents'`;
    const definitions = rows.map((r) => r.indexdef);
    for (const columns of ['(owner_id, project_id, archived_at, updated_at)', '(owner_id, archived_at, updated_at)', '(project_id)']) {
      expect(definitions).toContainEqual(expect.stringContaining(columns));
    }
  });
});
