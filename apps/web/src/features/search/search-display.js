// How search results are named and grouped on screen (contract §8.9).
import { SEARCH_LIMITS, SEARCH_TYPES } from '@devpilot/contracts';

/** A heading for each search type, in contract order. */
export const SEARCH_TYPE_LABELS = Object.freeze({
  projects: 'Projects',
  tasks: 'Tasks',
  knowledge: 'Knowledge documents',
  'ai-tools': 'AI tools',
  'ai-models': 'AI models',
  'agent-profiles': 'Agent profiles',
});

/** Type filter choices: one option per search type. */
export const SEARCH_TYPE_OPTIONS = Object.freeze(
  SEARCH_TYPES.map((type) => ({ value: type, label: SEARCH_TYPE_LABELS[type] })),
);

/** Whether the text is long enough to search (`q` is trimmed, 2–200 characters). */
export function isSearchable(text) {
  return typeof text === 'string' && text.trim().length >= SEARCH_LIMITS.Q_MIN;
}

/**
 * Results grouped by type: `[{ type, label, results }]`, groups in contract
 * order, results in the order the API returned them (relevance, then most
 * recently updated, G-14). Empty groups are left out.
 */
export function groupSearchResults(results) {
  return SEARCH_TYPES.map((type) => ({
    type,
    label: SEARCH_TYPE_LABELS[type],
    results: results.filter((result) => result.type === type),
  })).filter((group) => group.results.length > 0);
}
