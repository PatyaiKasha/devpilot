import { createDocumentPreference } from './document-preference.js';

/**
 * Color theme. `system` follows the OS (`color-scheme: light dark` in
 * tokens.css); `light` and `dark` set `data-theme` on <html>.
 */
export const themePreference = createDocumentPreference({
  attribute: 'data-theme',
  storageKey: 'devpilot.theme',
  values: ['system', 'light', 'dark'],
  fallback: 'system',
});

/** Sidebar width: `collapsed` shows icons only. */
export const sidebarPreference = createDocumentPreference({
  attribute: 'data-sidebar',
  storageKey: 'devpilot.sidebar',
  values: ['expanded', 'collapsed'],
  fallback: 'expanded',
});

export const allPreferences = [themePreference, sidebarPreference];
