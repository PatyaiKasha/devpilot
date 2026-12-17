// The text-search indexes (issue #50, architecture §8.3) against the test
// database: the migration creates exactly the expressions of
// `SEARCH_INDEXES`, the planner uses each index for a query that repeats its
// expression, and the vectors match and rank the way the search needs.
import { readFileSync } from 'node:fs';
import { SEARCH_TYPES } from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { SEARCH_INDEXES, SEARCH_TEXT_CONFIG, searchIndexSql } from '../src/search.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const migration = readFileSync(
  new URL('../prisma/migrations/20261217140000_add_search_indexes/migration.sql', import.meta.url),
  'utf8',
);

describe('SEARCH_INDEXES', () => {
  it('covers exactly the six search types of the contract', () => {
    expect(Object.keys(SEARCH_INDEXES).sort()).toEqual([...SEARCH_TYPES].sort());
  });

  it('is what the migration creates', () => {
    for (const type of Object.keys(SEARCH_INDEXES)) expect(migration).toContain(searchIndexSql(type));
    expect(migration.match(/CREATE INDEX/g)).toHaveLength(Object.keys(SEARCH_INDEXES).length);
  });

  it('never indexes agent profile instructions or knowledge tags', () => {
    expect(SEARCH_INDEXES['agent-profiles'].vector).not.toContain('instructions');
    expect(SEARCH_INDEXES.knowledge.vector).not.toContain('tags');
  });
});

const url = getTestDatabaseUrl();
// This file's own owner, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000050';

describe.skipIf(!url)('text-search indexes', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;

  const cleanUp = async () => {
    await db.knowledgeDocument.deleteMany({ where: { ownerId: OWNER_ID } });
    await db.task.deleteMany({ where: { ownerId: OWNER_ID } });
    await db.project.deleteMany({ where: { ownerId: OWNER_ID } });
  };
  beforeEach(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  /** The WHERE clause of a search over one type; `$1` is the tsquery text. */
  const searchWhere = ({ vector, predicate }) =>
    `(${vector}) @@ to_tsquery('${SEARCH_TEXT_CONFIG}', $1)${predicate ? ` AND ${predicate}` : ''}`;

  /**
   * The plan of a search over one type when only its search index could serve
   * it. On these tiny tables the planner would otherwise pick a sequential
   * scan or another index, which says nothing about whether the expression
   * matches. The other non-constraint indexes are dropped inside a
   * transaction that is always rolled back.
   */
  async function planWithOnlySearchIndex(entry) {
    const rollback = new Error('rollback');
    try {
      await db.$transaction(async (tx) => {
        const others = await tx.$queryRaw`
          SELECT i.relname AS name FROM pg_index x
          JOIN pg_class i ON i.oid = x.indexrelid
          WHERE x.indrelid = ${entry.table}::regclass AND i.relname <> ${entry.index}
            AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = x.indexrelid)`;
        for (const { name } of others) await tx.$executeRawUnsafe(`DROP INDEX "${name}"`);
        await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
        const plan = await tx.$queryRawUnsafe(
          `EXPLAIN SELECT id FROM "${entry.table}" WHERE ${searchWhere(entry)}`,
          'devpilot:*',
        );
        rollback.plan = plan.map((row) => row['QUERY PLAN']).join('\n');
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return rollback.plan;
  }

  /** The plan looks up the text match in the index, not only its partial-index predicate. */
  const matchesInIndex = (plan, index) =>
    new RegExp(`Bitmap Index Scan on ${index}\\b.*\\n\\s+Index Cond: .*@@`).test(plan);

  it.each(Object.entries(SEARCH_INDEXES))('the planner can use the %s index', async (_type, entry) => {
    const plan = await planWithOnlySearchIndex(entry);
    expect(matchesInIndex(plan, entry.index), plan).toBe(true);
  });

  it('the planner cannot use an index for an expression that differs from it', async () => {
    const { projects } = SEARCH_INDEXES;
    const english = { ...projects, vector: projects.vector.replaceAll("'simple'", "'english'") };
    const plan = await planWithOnlySearchIndex(english);
    expect(matchesInIndex(plan, projects.index), plan).toBe(false);
  });

  it('matches whole words and prefixes, case-insensitively, in any language', async () => {
    const project = await db.project.create({
      data: { ownerId: OWNER_ID, name: 'DevPilot', description: 'Рабочее пространство разработчика' },
    });
    const find = async (query) => {
      const rows = await db.$queryRawUnsafe(
        `SELECT id FROM projects WHERE owner_id = $2::uuid AND ${searchWhere(SEARCH_INDEXES.projects)}`,
        query,
        OWNER_ID,
      );
      return rows.map((row) => row.id);
    };
    expect(await find('devpilot')).toEqual([project.id]);
    expect(await find('dev:*')).toEqual([project.id]);
    expect(await find('пространство')).toEqual([project.id]);
    expect(await find('pilot')).toEqual([]);
  });

  it('ranks a title match above a body match', async () => {
    const inTitle = await db.knowledgeDocument.create({
      data: { ownerId: OWNER_ID, title: 'Migration guide', category: 'notes', content: 'Steps.' },
    });
    const inBody = await db.knowledgeDocument.create({
      data: { ownerId: OWNER_ID, title: 'Release notes', category: 'notes', content: 'See the migration guide.' },
    });
    const rows = await db.$queryRawUnsafe(
      `SELECT id FROM knowledge_documents
       WHERE owner_id = $2::uuid AND ${searchWhere(SEARCH_INDEXES.knowledge)}
       ORDER BY ts_rank(${SEARCH_INDEXES.knowledge.vector}, to_tsquery('${SEARCH_TEXT_CONFIG}', $1)) DESC`,
      'migration',
      OWNER_ID,
    );
    expect(rows.map((row) => row.id)).toEqual([inTitle.id, inBody.id]);
  });

  it('leaves archived records out of the partial index predicate', async () => {
    const project = await db.project.create({ data: { ownerId: OWNER_ID, name: 'Project' } });
    await db.task.create({ data: { ownerId: OWNER_ID, projectId: project.id, title: 'Searchable', position: 1000 } });
    await db.task.create({
      data: {
        ownerId: OWNER_ID,
        projectId: project.id,
        title: 'Searchable archived',
        position: 2000,
        archivedAt: new Date('2026-12-10T09:00:00.000Z'),
      },
    });
    const rows = await db.$queryRawUnsafe(
      `SELECT title FROM tasks WHERE owner_id = $2::uuid AND ${searchWhere(SEARCH_INDEXES.tasks)}`,
      'searchable',
      OWNER_ID,
    );
    expect(rows).toEqual([{ title: 'Searchable' }]);
  });
});
