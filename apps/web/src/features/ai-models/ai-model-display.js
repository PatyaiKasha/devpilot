// How model metadata is shown. Prices, context windows and capabilities are
// user-maintained notes, not live or verified facts (contract §7.5): a null
// value is shown as "unknown", never as 0.

export const UNKNOWN = 'unknown';

const integer = new Intl.NumberFormat('en-US');

/** A context window as "128,000 tokens", or "unknown". */
export function formatContextWindow(tokens) {
  return tokens === null ? UNKNOWN : `${integer.format(tokens)} tokens`;
}

/**
 * A price per million tokens in its currency, e.g. "$2.50" or "€0.40".
 * Codes `Intl` does not know (G-15 only checks the shape) fall back to
 * "2.50 XYZ". Null is "unknown".
 */
export function formatPrice(amount, currency) {
  if (amount === null) return UNKNOWN;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(amount);
  } catch {
    const number = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
    return `${number.format(amount)} ${currency}`;
  }
}

/**
 * Models of one list page grouped by provider:
 * `[{ providerId, provider, models }]`, groups in provider name order (an
 * unknown provider last), models in the list's own order.
 */
export function groupModelsByProvider(models, providersById) {
  const groups = new Map();
  for (const model of models) {
    if (!groups.has(model.providerId)) {
      groups.set(model.providerId, {
        providerId: model.providerId,
        provider: providersById.get(model.providerId) ?? null,
        models: [],
      });
    }
    groups.get(model.providerId).models.push(model);
  }
  return [...groups.values()].toSorted((a, b) => {
    if (!a.provider || !b.provider) return a.provider ? -1 : b.provider ? 1 : 0;
    return a.provider.name.localeCompare(b.provider.name);
  });
}
