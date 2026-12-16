// Dates in project screens. Data is loaded in the browser, so the user's
// locale and time zone apply and there is no server-rendered text to match.
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** An ISO datetime as date and time, e.g. "16 Dec 2026, 14:05". */
export function formatDateTime(iso) {
  return DATE_TIME.format(new Date(iso));
}

/** An ISO datetime as a date, e.g. "16 Dec 2026". */
export function formatDate(iso) {
  return DATE.format(new Date(iso));
}
