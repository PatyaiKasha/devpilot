/** `NUMERIC(14,6)` → number: at most 14 significant digits, exact in a double (G-18). */
const toPrice = (value) => (value === null ? null : value.toNumber());

/**
 * Persistence record → AI Model DTO (contract §7.5, architecture §8.5).
 * Field by field, so `ownerId` and any future column never reach a client.
 * A null price stays null: unknown, never zero.
 *
 * @param {{ id: string, providerId: string, name: string, modelKey: string | null,
 *   description: string | null, capabilities: string[], contextWindow: number | null,
 *   inputPricePerMillion: { toNumber(): number } | null, outputPricePerMillion: { toNumber(): number } | null,
 *   currency: string, notes: string | null, isPreferred: boolean, createdAt: Date, updatedAt: Date }} record
 */
export function toAiModelDto(record) {
  return {
    id: record.id,
    providerId: record.providerId,
    name: record.name,
    modelKey: record.modelKey,
    description: record.description,
    capabilities: record.capabilities,
    contextWindow: record.contextWindow,
    inputPricePerMillion: toPrice(record.inputPricePerMillion),
    outputPricePerMillion: toPrice(record.outputPricePerMillion),
    currency: record.currency,
    notes: record.notes,
    isPreferred: record.isPreferred,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
