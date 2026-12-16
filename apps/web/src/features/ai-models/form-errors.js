// Field messages for the catalog forms: `{ field: message }` from Zod issues
// (client validation) or API `details[]` (`field` is a dotted path). Each form
// writes its own words per field and issue code; `default` covers the rest.

export const GENERIC_MESSAGE = 'This value is not valid.';

/** The message for a field and an issue code. */
export function fieldMessage(messages, field, code) {
  const own = messages[field] ?? {};
  return own[code] ?? own.default ?? GENERIC_MESSAGE;
}

/** `{ field: message }` for the first issue of each known field. */
export function fieldErrorsFrom(issues, fields, messages) {
  const errors = {};
  for (const issue of issues) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!fields.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(messages, field, issue.code);
  }
  return errors;
}

export const characters = (max) => `Use at most ${max.toLocaleString('en-US')} characters.`;
