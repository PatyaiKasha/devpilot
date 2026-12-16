import { isUuid } from '../../common/ids.js';

import { aiProviderNotFound } from './ai-provider.errors.js';
import { toAiProviderDto } from './ai-provider.mapper.js';

/**
 * AI Provider use cases (architecture §6.4): catalog data, not a connection
 * or credential record. Inputs are already parsed by the contract schemas.
 * No detail endpoint and no delete in v1 (contract §8.4): models reference
 * providers.
 *
 * @param {{ repository: ReturnType<typeof import('./ai-provider.repository.js').createAiProviderRepository> }} deps
 */
export function createAiProviderService({ repository }) {
  return {
    async listAiProviders(actor, query) {
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toAiProviderDto), totalItems };
    },

    async createAiProvider(actor, input) {
      return toAiProviderDto(await repository.create(actor.id, input));
    },

    /** 404 for a malformed, unknown or foreign ID alike (contract §10, ADR-001). */
    async updateAiProvider(actor, providerId, input) {
      if (!isUuid(providerId)) throw aiProviderNotFound();
      const provider = await repository.update(actor.id, providerId, input);
      if (!provider) throw aiProviderNotFound();
      return toAiProviderDto(provider);
    },
  };
}
