// The names in a comma-separated text and the suggestions for a new one.

/** The most suggestions shown at once. */
export const MAX_SUGGESTIONS = 8;

/** Comma-separated text → its names, trimmed; blank ones are dropped. */
export function splitNames(text) {
  return text
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/** `names` with those of `added` that are not there yet, in any case. */
export function addNames(names, added) {
  const result = [...names];
  const known = new Set(names.map((name) => name.toLowerCase()));
  for (const name of added) {
    if (known.has(name.toLowerCase())) continue;
    known.add(name.toLowerCase());
    result.push(name);
  }
  return result;
}

/** Where `term` starts in `name`: at its beginning or at a later word; -1 if at neither. Both in lower case. */
function matchIndex(name, term) {
  let index = name.indexOf(term);
  while (index > 0 && /[\p{L}\p{N}]/u.test(name[index - 1])) index = name.indexOf(term, index + 1);
  return index;
}

/**
 * The suggestions for the typed text, as `[{ name, matchStart, matchEnd }]`:
 * the exact name first, then names that start with the text, then names with
 * a later word that does; within each, in the order of `suggestions`. The
 * `chosen` names are left out.
 */
export function suggestionsFor(text, suggestions, chosen) {
  const typed = text.trim().toLowerCase();
  if (typed === '') return [];
  const known = new Set(chosen.map((name) => name.toLowerCase()));

  const exact = [];
  const prefix = [];
  const word = [];
  for (const name of suggestions) {
    const lower = name.toLowerCase();
    const matchStart = matchIndex(lower, typed);
    if (matchStart === -1 || known.has(lower)) continue;
    const group = lower === typed ? exact : matchStart === 0 ? prefix : word;
    group.push({ name, matchStart, matchEnd: matchStart + typed.length });
  }
  return [...exact, ...prefix, ...word].slice(0, MAX_SUGGESTIONS);
}

/**
 * The names in `lists` (one array of names per record), the most used first.
 * Names that differ only in case appear once, in their most used spelling.
 */
export function namesByUse(lists) {
  const uses = new Map();
  for (const name of lists.flat()) {
    // The field separates names with commas, so it cannot hold such a name.
    if (!name.includes(',')) uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  return addNames([], [...uses].toSorted((a, b) => b[1] - a[1]).map(([name]) => name));
}
