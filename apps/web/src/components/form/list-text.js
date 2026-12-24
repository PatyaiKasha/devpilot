// The text of a comma-separated input and the item at the text cursor.

/** The most suggestions shown at once. */
export const MAX_SUGGESTIONS = 8;

/** `{ start, end, term }`: where the item at `caret` is in `text`, and what is typed of it before the cursor. */
export function itemAt(text, caret) {
  const start = text.lastIndexOf(',', caret - 1) + 1;
  const comma = text.indexOf(',', caret);
  return {
    start: caret === 0 ? 0 : start,
    end: comma === -1 ? text.length : comma,
    term: caret === 0 ? '' : text.slice(start, caret).trim(),
  };
}

/** Where `term` starts in `name`: at its beginning or at a later word; -1 if at neither. Both in lower case. */
function matchIndex(name, term) {
  let index = name.indexOf(term);
  while (index > 0 && /[\p{L}\p{N}]/u.test(name[index - 1])) index = name.indexOf(term, index + 1);
  return index;
}

/**
 * The suggestions for the item at `caret`, as `[{ name, matchStart, matchEnd }]`:
 * the exact name first, then names that start with the typed text, then names
 * with a later word that does; within each, in the order of `suggestions`.
 * Names that are already in the text are left out.
 */
export function suggestionsAt(text, caret, suggestions) {
  const { start, end, term } = itemAt(text, caret);
  if (term === '') return [];
  const typed = term.toLowerCase();
  const others = new Set(`${text.slice(0, start)},${text.slice(end)}`.split(',').map((item) => item.trim().toLowerCase()));

  const exact = [];
  const prefix = [];
  const word = [];
  for (const name of suggestions) {
    const lower = name.toLowerCase();
    const matchStart = matchIndex(lower, typed);
    if (matchStart === -1 || others.has(lower)) continue;
    const group = lower === typed ? exact : matchStart === 0 ? prefix : word;
    group.push({ name, matchStart, matchEnd: matchStart + typed.length });
  }
  return [...exact, ...prefix, ...word].slice(0, MAX_SUGGESTIONS);
}

/**
 * Puts `name` in place of the item at `caret`: `{ text, caret }`. After the
 * last item a comma follows, ready for the next one.
 */
export function replaceItemAt(text, caret, name) {
  const { start, end } = itemAt(text, caret);
  const before = `${text.slice(0, start)}${start === 0 ? '' : ' '}${name}${end === text.length ? ', ' : ''}`;
  return { text: before + text.slice(end), caret: before.length };
}
