/** Text PostgreSQL can store: no NUL characters or half surrogate pairs, at most `max` UTF-16 units. */
export function storableText(text, max) {
  return text.slice(0, max).replaceAll('\0', '\uFFFD').toWellFormed();
}
