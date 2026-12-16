// How AI Tool categories and the registry state are shown. The values come
// from the contract (contract §6); only the words live here. `isEnabled` is a
// registry preference, not a connection state (contract §6, architecture
// §6.3): the words never suggest that DevPilot is connected to a tool.
import { AI_TOOL_CATEGORIES } from '@devpilot/contracts';

const CATEGORY_LABELS = {
  ide: 'IDE',
  coding_assistant: 'Coding assistant',
  agent_platform: 'Agent platform',
  terminal: 'Terminal',
  research: 'Research',
  design: 'Design',
  other: 'Other',
};

/** `[{ value, label }]` in contract order. */
export const AI_TOOL_CATEGORY_OPTIONS = Object.freeze(
  AI_TOOL_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
);

/** The `isEnabled` filter choices (query values `true` and `false`). */
export const ENABLED_FILTER_OPTIONS = Object.freeze([
  { value: 'true', label: 'Enabled' },
  { value: 'false', label: 'Disabled' },
]);

export function categoryLabel(category) {
  return CATEGORY_LABELS[category] ?? category;
}

/** The registry state as text and tone: never "connected" or "available". */
export function enabledDisplay(isEnabled) {
  return isEnabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled', tone: 'neutral' };
}

/** A website URL without its scheme and trailing slash, for a compact link text. */
export function displayUrl(url) {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}
