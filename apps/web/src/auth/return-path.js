import { safeNextPath } from './safe-next-path.js';

const KEY = 'devpilot.signInReturnPath';

function storage() {
  try {
    return globalThis.window?.sessionStorage ?? null;
  } catch {
    return null; // storage blocked by the browser
  }
}

/**
 * Remembers where a signed-out user was going, for this tab only. Kept out of
 * the sign-in URL, so no link can choose where sign-in sends the browser.
 */
export function rememberReturnPath(path) {
  try {
    storage()?.setItem(KEY, path);
  } catch {
    // Quota or privacy mode: sign-in then returns to the Overview.
  }
}

/** The remembered path (same-origin only, see safeNextPath), or the Overview; forgets it. */
export function takeReturnPath() {
  let path;
  try {
    path = storage()?.getItem(KEY) ?? undefined;
    storage()?.removeItem(KEY);
  } catch {
    path = undefined;
  }
  return safeNextPath(path);
}
