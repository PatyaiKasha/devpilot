import { toSearchResultDto } from './search.mapper.js';

/**
 * The search use case (contract §8.9, architecture §6.8, G-14, G-21): the
 * actor's records of the requested types that match `q`, by relevance, then
 * `updatedAt` descending. Archived projects, tasks and knowledge documents
 * are left out; disabled tools, models and agent profiles are included.
 * Excerpts are at most 200 characters of plain text, never an agent
 * profile's instructions or a whole long document.
 *
 * @param {{ repository: ReturnType<typeof import('./search.repository.js').createSearchRepository> }} deps
 */
export function createSearchService({ repository }) {
  return {
    /** @param {{ q: string, types: string[], page: number, pageSize: number }} query */
    async search(actor, { q, types, page, pageSize }) {
      const { rows, totalItems } = await repository.search(actor.id, { q, types, page, pageSize });
      return { items: rows.map(toSearchResultDto), totalItems };
    },
  };
}
