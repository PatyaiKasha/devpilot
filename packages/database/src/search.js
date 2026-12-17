// Text-search vectors of the six searchable types (contract §8.9,
// architecture §6.8 and §8.3, issue #50).
//
// Each type has one GIN index on a `to_tsvector` expression, created by the
// migration `add_search_indexes`. PostgreSQL uses an expression index only
// when a query repeats the expression exactly, so the search query builds its
// `@@` match from `vector` below, and `test/search-indexes.test.js` checks
// that the planner picks the index for it.
//
// - Text search configuration `simple`: lower-casing, no stemming and no stop
//   words, so content in any language matches word for word.
// - Weights: the field that becomes the result `title` is `A`, the other
//   fields `B` (knowledge `content`: `C`), so `ts_rank` ranks title matches
//   first (G-14: relevance, then `updatedAt` descending).
// - The fields are the ones the list `q` filters match. Agent profile
//   `instructions` are not searchable (G-21: never shown as an excerpt).
// - Projects, tasks and knowledge documents are indexed only while not
//   archived (G-21: archived records are left out), so the query must also
//   repeat `predicate`.
//
// Prisma does not manage expression indexes and leaves them alone (no drift
// in `migrate dev`). Changing an expression here needs a new migration that
// drops and recreates the index.

/** @param {string} column @param {'A' | 'B' | 'C'} weight */
const weighted = (column, weight) => `setweight(to_tsvector('simple'::regconfig, COALESCE(${column}, '')), '${weight}')`;

/** @param {Array<[string, 'A' | 'B' | 'C']>} columns */
const vector = (columns) => columns.map(([column, weight]) => weighted(column, weight)).join(' || ');

export const SEARCH_TEXT_CONFIG = 'simple';

/**
 * Per search type (the `types` values of contract §8.9): the table, the index
 * name, the indexed expression and the partial-index predicate (or `null`).
 * Every value is a fixed SQL fragment, never user input.
 */
export const SEARCH_INDEXES = Object.freeze({
  projects: Object.freeze({
    table: 'projects',
    index: 'projects_search_idx',
    vector: vector([
      ['name', 'A'],
      ['description', 'B'],
    ]),
    predicate: 'archived_at IS NULL',
  }),
  tasks: Object.freeze({
    table: 'tasks',
    index: 'tasks_search_idx',
    vector: vector([
      ['title', 'A'],
      ['description', 'B'],
    ]),
    predicate: 'archived_at IS NULL',
  }),
  knowledge: Object.freeze({
    table: 'knowledge_documents',
    index: 'knowledge_documents_search_idx',
    vector: vector([
      ['title', 'A'],
      ['content', 'C'],
    ]),
    predicate: 'archived_at IS NULL',
  }),
  'ai-tools': Object.freeze({
    table: 'ai_tools',
    index: 'ai_tools_search_idx',
    vector: vector([
      ['name', 'A'],
      ['description', 'B'],
    ]),
    predicate: null,
  }),
  'ai-models': Object.freeze({
    table: 'ai_models',
    index: 'ai_models_search_idx',
    vector: vector([
      ['name', 'A'],
      ['model_key', 'B'],
    ]),
    predicate: null,
  }),
  'agent-profiles': Object.freeze({
    table: 'agent_profiles',
    index: 'agent_profiles_search_idx',
    vector: vector([
      ['name', 'A'],
      ['role', 'B'],
      ['description', 'B'],
    ]),
    predicate: null,
  }),
});

/** The `CREATE INDEX` statement for one search type (used by the migration test). */
export function searchIndexSql(type) {
  const { table, index, vector: expression, predicate } = SEARCH_INDEXES[type];
  return `CREATE INDEX "${index}" ON "${table}" USING GIN ((${expression}))${predicate ? ` WHERE ${predicate}` : ''};`;
}
