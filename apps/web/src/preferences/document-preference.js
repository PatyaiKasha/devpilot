import { useSyncExternalStore } from 'react';

/**
 * A user preference kept in `localStorage` and mirrored as an attribute on
 * <html>, where CSS reads it. The attribute is the source of truth in the
 * browser: the script from `preferenceInitScript()` sets it before the first
 * paint, so a reload shows the stored theme and sidebar without a flash.
 *
 * The `fallback` value is not stored: choosing it removes the attribute and
 * the storage entry.
 */
export function createDocumentPreference({ attribute, storageKey, values, fallback }) {
  if (!values.includes(fallback)) throw new Error(`${attribute}: fallback must be one of the values`);
  const listeners = new Set();

  function read() {
    if (typeof document === 'undefined') return fallback;
    const value = document.documentElement.getAttribute(attribute);
    return values.includes(value) ? value : fallback;
  }

  function write(value) {
    if (!values.includes(value)) throw new Error(`${attribute}: unknown value "${value}"`);
    const root = document.documentElement;
    if (value === fallback) root.removeAttribute(attribute);
    else root.setAttribute(attribute, value);
    try {
      if (value === fallback) globalThis.localStorage.removeItem(storageKey);
      else globalThis.localStorage.setItem(storageKey, value);
    } catch {
      // Storage can be unavailable (privacy mode, quota): the choice then
      // lasts until the page is reloaded.
    }
    for (const listener of listeners) listener();
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** `[value, setValue]`. The server render and hydration use `fallback`. */
  function usePreference() {
    const value = useSyncExternalStore(subscribe, read, () => fallback);
    return [value, write];
  }

  return { attribute, storageKey, values, fallback, read, write, subscribe, usePreference };
}

/**
 * The inline script that copies the stored preferences onto <html> before the
 * page renders. Only listed values are applied; anything else in storage is
 * ignored. Rendered in `pages/_document.js`.
 */
export function preferenceInitScript(preferences) {
  const entries = preferences.map(({ attribute, storageKey, values, fallback }) => ({
    attribute,
    storageKey,
    values: values.filter((value) => value !== fallback),
  }));
  return (
    `(function(){try{var d=document.documentElement;${JSON.stringify(entries)}.forEach(function(p){` +
    `var v=localStorage.getItem(p.storageKey);if(p.values.indexOf(v)!==-1)d.setAttribute(p.attribute,v);` +
    `});}catch(e){}})();`
  );
}
