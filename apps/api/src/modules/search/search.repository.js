import { SEARCH_INDEXES, SEARCH_TEXT_CONFIG } from '@devpilot/database';

/**
 * Characters of knowledge `content` read for an excerpt: enough for 200
 * characters of plain text after the Markdown is stripped, never the whole
 * body of a long document.
 */
export const KNOWLEDGE_EXCERPT_SOURCE_LENGTH = 2000;

/**
 * Per search type: the result `title` column and the column the excerpt is
 * made from (G-21: an agent profile's excerpt is its `description`, never its
 * `instructions`; a knowledge document's is the start of its `content`).
 * Fixed SQL fragments, never user input.
 */
const RESULT_COLUMNS = Object.freeze({
  projects: { title: 'name', excerpt: 'description' },
  tasks: { title: 'title', excerpt: 'description' },
  knowledge: { title: 'title', excerpt: `left(content, ${KNOWLEDGE_EXCERPT_SOURCE_LENGTH})` },
  'ai-tools': { title: 'name', excerpt: 'description' },
  'ai-models': { title: 'name', excerpt: 'description' },
  'agent-profiles': { title: 'name', excerpt: 'description' },
});

/**
 * The tsquery of a search text, built by PostgreSQL from `$1`: the words the
 * `simple` configuration finds in it (the same parser as the indexed
 * vectors), each as a prefix (`:*`), all required (`&`). Lexemes are quoted
 * as tsquery literals (`'` doubled, `\` escaped), so no character of the
 * text is read as a tsquery operator. NULL when the text has no word: then
 * nothing matches.
 */
const QUERY_CTE = `search_query AS (
  SELECT string_agg(
    '''' || replace(replace(lexeme, '\\', '\\\\'), '''', '''''') || ''':*',
    ' & ' ORDER BY lexeme
  )::tsquery AS query
  FROM unnest(to_tsvector('${SEARCH_TEXT_CONFIG}'::regconfig, $1::text))
)`;

/**
 * The matching rows of one type. The `@@` match repeats the indexed
 * expression and the partial-index predicate exactly (SEARCH_INDEXES), so
 * PostgreSQL can use the GIN index; archived projects, tasks and documents
 * are left out by that predicate (G-21). Scoped by the owner (`$2`).
 */
function typeHits(type) {
  const { table, vector, predicate } = SEARCH_INDEXES[type];
  const { title, excerpt } = RESULT_COLUMNS[type];
  return `SELECT '${type}'::text AS type, id, ${title}::text AS title, ${excerpt}::text AS excerpt,
    updated_at, ts_rank(${vector}, search_query.query) AS rank
  FROM "${table}", search_query
  WHERE owner_id = $2::uuid AND (${vector}) @@ search_query.query${predicate ? ` AND ${predicate}` : ''}`;
}

/** The CTEs of a search over `types`: the tsquery, then every hit. */
function hitsSql(types) {
  return `WITH ${QUERY_CTE}, hits AS (${types.map(typeHits).join('\nUNION ALL\n')})`;
}

/**
 * Read-only search over the six searchable tables (contract §8.9,
 * architecture §6.8). Every query is scoped by `ownerId`. Rows leave here as
 * raw rows and are mapped to result DTOs by the service.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createSearchRepository(db) {
  return {
    /**
     * One page of hits ordered by relevance, then `updatedAt` descending
     * (G-14); the type order of contract §8.9 and the ID break the remaining
     * ties, so pages never overlap. Page and count are read in one snapshot.
     *
     * @param {string} ownerId
     * @param {{ q: string, types: string[], page: number, pageSize: number }} query
     */
    search(ownerId, { q, types, page, pageSize }) {
      const typeOrder = Object.keys(SEARCH_INDEXES);
      const hits = hitsSql(types);
      return db.$transaction(
        async (tx) => {
          const rows = await tx.$queryRawUnsafe(
            `${hits}
            SELECT type, id, title, excerpt, updated_at FROM hits
            ORDER BY rank DESC, updated_at DESC, array_position($3::text[], type), id
            LIMIT $4 OFFSET $5`,
            q,
            ownerId,
            typeOrder,
            pageSize,
            (page - 1) * pageSize,
          );
          const [{ total }] = await tx.$queryRawUnsafe(`${hits} SELECT count(*)::int AS total FROM hits`, q, ownerId);
          return { rows, totalItems: total };
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },
  };
}
