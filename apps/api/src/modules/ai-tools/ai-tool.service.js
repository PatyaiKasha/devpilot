import { isUuid } from '../../common/ids.js';

import { aiToolNotFound } from './ai-tool.errors.js';
import { toAiToolDto } from './ai-tool.mapper.js';

/**
 * AI Tool use cases (architecture §6.3): a registry, not an integration.
 * `isEnabled` is a registry preference; nothing here connects to a tool.
 * Inputs are already parsed by the contract schemas (trimmed, defaults
 * applied). No delete in v1.
 *
 * @param {{ repository: ReturnType<typeof import('./ai-tool.repository.js').createAiToolRepository> }} deps
 */
export function createAiToolService({ repository }) {
  return {
    async listAiTools(actor, query) {
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toAiToolDto), totalItems };
    },

    async createAiTool(actor, input) {
      return toAiToolDto(await repository.create(actor.id, input));
    },

    /** 404 for a malformed, unknown or foreign ID alike (contract §10, ADR-001). */
    async getAiToolById(actor, toolId) {
      if (!isUuid(toolId)) throw aiToolNotFound();
      const tool = await repository.findById(actor.id, toolId);
      if (!tool) throw aiToolNotFound();
      return toAiToolDto(tool);
    },

    async updateAiTool(actor, toolId, input) {
      if (!isUuid(toolId)) throw aiToolNotFound();
      const tool = await repository.update(actor.id, toolId, input);
      if (!tool) throw aiToolNotFound();
      return toAiToolDto(tool);
    },
  };
}
