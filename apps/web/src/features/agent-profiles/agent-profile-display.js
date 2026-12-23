// How Agent Profiles are shown. A profile is a saved configuration, never a
// running agent (contract §7.6): `isEnabled` means "can be selected" for a run,
// so the words never suggest an execution state or a live connection.

/** The one-line reminder every Agent Profiles screen carries. */
export const CONFIGURATION_NOTICE =
  'An agent profile is a saved configuration, not a running agent. A run uses its instructions and documents, but not its preferred tool and model.';

/** The `isEnabled` filter choices (query values `true` and `false`). */
export const ENABLED_FILTER_OPTIONS = Object.freeze([
  { value: 'true', label: 'Enabled' },
  { value: 'false', label: 'Disabled' },
]);

/** The selectable state as text and tone: never "running", "active" or "online". */
export function enabledDisplay(isEnabled) {
  return isEnabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled', tone: 'neutral' };
}

/** A profile's own page. */
export function profileHref(profile) {
  return { pathname: '/agents/[profileId]', query: { profileId: profile.id } };
}

/** The editor of a new profile, prefilled from `template` when given. */
export function newProfileHref(template) {
  return { pathname: '/agents/new', query: template ? { from: template.id } : {} };
}

/**
 * Names for referenced IDs, in the profile's order: `[{ id, label, href, missing }]`.
 * `byId` maps an ID to its record; `describe(record)` gives `{ label, href }`.
 * An ID not in `byId` (archived since, or past the loaded page) keeps a
 * neutral label, so a stored reference is never hidden (G-08).
 */
export function referenceItems(ids, byId, describe, missingLabel) {
  return ids.map((id) => {
    const record = byId.get(id);
    return record ? { id, ...describe(record), missing: false } : { id, label: missingLabel, href: null, missing: true };
  });
}
