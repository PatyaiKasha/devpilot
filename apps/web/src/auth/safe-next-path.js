/** Browsers drop tabs and newlines from URLs, so `/\t/evil.example` would become `//evil.example`. */
function hasControlCharacter(text) {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * The in-app path to return to after sign-in, from the `next` query value.
 * Only a same-origin path is accepted (`/projects?x=1`); anything else, such
 * as `//evil.example` or `https://…`, falls back to the Overview.
 */
export function safeNextPath(value) {
  const path = Array.isArray(value) ? value[0] : value;
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    hasControlCharacter(path)
  ) {
    return '/';
  }
  if (path === '/sign-in' || path.startsWith('/sign-in?')) return '/';
  return path;
}
