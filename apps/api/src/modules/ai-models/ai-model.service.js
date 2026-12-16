import { isUuid } from '../../common/ids.js';

import { aiModelNotFound, providerNotFound } from './ai-model.errors.js';
import { toAiModelDto } from './ai-model.mapper.js';

/**
 * AI Model use cases (architecture §6.4): catalog metadata, maintained by the
 * user; nothing here calls a provider or verifies prices. Inputs are already
 * parsed by the contract schemas, which enforce every field rule (`400
 * VALIDATION_ERROR`, G-18); `INVALID_MODEL_METADATA` stays reserved (G-19).
 *
 * - A referenced provider must be the actor's (`404 PROVIDER_NOT_FOUND`, also
 *   for a malformed ID), in the body and in the list filter.
 * - At most one model is preferred: making one preferred clears the previous
 *   one in the same transaction (contract §7.5).
 * - No delete in v1.
 *
 * @param {{ repository: ReturnType<typeof import('./ai-model.repository.js').createAiModelRepository> }} deps
 */
export function createAiModelService({ repository }) {
  /**
   * The provider check needs no row lock: providers cannot be deleted in v1
   * (contract §8.4), so a provider found here still exists at commit.
   */
  async function requireProvider(repo, actor, providerId) {
    if (!isUuid(providerId) || !(await repo.providerExists(actor.id, providerId))) throw providerNotFound();
  }

  return {
    async listAiModels(actor, query) {
      if (query.providerId !== undefined) await requireProvider(repository, actor, query.providerId);
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toAiModelDto), totalItems };
    },

    createAiModel(actor, input) {
      return repository.transaction(async (repo) => {
        await requireProvider(repo, actor, input.providerId);
        return toAiModelDto(await repo.create(actor.id, input));
      });
    },

    /** 404 for a malformed, unknown or foreign ID alike (contract §10, ADR-001). */
    async getAiModelById(actor, modelId) {
      if (!isUuid(modelId)) throw aiModelNotFound();
      const model = await repository.findById(actor.id, modelId);
      if (!model) throw aiModelNotFound();
      return toAiModelDto(model);
    },

    /**
     * An unknown model answers 404 before an unknown provider does. A throw
     * rolls the transaction back, so a failed write never clears the
     * previous preferred model.
     */
    async updateAiModel(actor, modelId, input) {
      if (!isUuid(modelId)) throw aiModelNotFound();
      return repository.transaction(async (repo) => {
        if (!(await repo.modelExists(actor.id, modelId))) throw aiModelNotFound();
        if (input.providerId !== undefined) await requireProvider(repo, actor, input.providerId);
        const model = await repo.update(actor.id, modelId, input);
        if (!model) throw aiModelNotFound();
        return toAiModelDto(model);
      });
    },
  };
}
