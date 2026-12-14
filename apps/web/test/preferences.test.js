// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDocumentPreference, preferenceInitScript } from '../src/preferences/document-preference.js';
import { allPreferences, sidebarPreference, themePreference } from '../src/preferences/preferences.js';

const root = document.documentElement;

function reset() {
  localStorage.clear();
  root.removeAttribute('data-theme');
  root.removeAttribute('data-sidebar');
}

beforeEach(reset);
afterEach(() => {
  reset();
  vi.restoreAllMocks();
});

describe('createDocumentPreference', () => {
  it('rejects a fallback that is not one of the values', () => {
    expect(() =>
      createDocumentPreference({ attribute: 'data-x', storageKey: 'x', values: ['a'], fallback: 'b' }),
    ).toThrow(/fallback/);
  });

  it('writes the attribute and storage, and the fallback removes both', () => {
    themePreference.write('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(localStorage.getItem('devpilot.theme')).toBe('dark');
    expect(themePreference.read()).toBe('dark');

    themePreference.write('system');
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('devpilot.theme')).toBeNull();
    expect(themePreference.read()).toBe('system');
  });

  it('rejects unknown values and reads unknown attributes as the fallback', () => {
    expect(() => themePreference.write('sepia')).toThrow(/unknown value/);
    root.dataset.theme = 'sepia';
    expect(themePreference.read()).toBe('system');
  });

  it('still applies the choice when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    sidebarPreference.write('collapsed');
    expect(root.dataset.sidebar).toBe('collapsed');
  });

  it('re-renders subscribers when the value changes', () => {
    const { result } = renderHook(() => sidebarPreference.usePreference());
    expect(result.current[0]).toBe('expanded');
    act(() => result.current[1]('collapsed'));
    expect(result.current[0]).toBe('collapsed');
  });
});

describe('preferenceInitScript', () => {
  function runScript() {
    // The same code the browser runs from <script> in _document.js.
    new Function(preferenceInitScript(allPreferences))();
  }

  it('copies stored values onto <html> before React renders', () => {
    localStorage.setItem('devpilot.theme', 'dark');
    localStorage.setItem('devpilot.sidebar', 'collapsed');
    runScript();
    expect(root.dataset.theme).toBe('dark');
    expect(root.dataset.sidebar).toBe('collapsed');
  });

  it('ignores unknown and fallback values', () => {
    localStorage.setItem('devpilot.theme', '"><img src=x>');
    localStorage.setItem('devpilot.sidebar', 'expanded');
    runScript();
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(root.hasAttribute('data-sidebar')).toBe(false);
  });

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(runScript).not.toThrow();
  });
});
