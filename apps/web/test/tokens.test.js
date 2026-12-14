import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

/** Custom properties declared in the first `:root { … }` block. */
function rootTokens() {
  const block = css.match(/^:root\s*\{([\s\S]*?)^\}/m)[1].replaceAll(/\/\*[\s\S]*?\*\//g, '');
  return new Map(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
}

const tokens = rootTokens();

// Blueprint §5.3: color roles, typography, spacing, radii, shadows, focus,
// transitions and z-index layers.
const REQUIRED = [
  '--color-bg',
  '--color-surface',
  '--color-surface-elevated',
  '--color-border',
  '--color-text-primary',
  '--color-text-secondary',
  '--color-accent',
  '--color-success',
  '--color-warning',
  '--color-danger',
  '--color-focus-ring',
  '--focus-ring',
  '--font-family-sans',
  '--font-size-md',
  '--font-weight-regular',
  '--line-height-normal',
  '--space-4',
  '--radius-md',
  '--shadow-md',
  '--duration-normal',
  '--easing-standard',
  '--z-dialog',
];

describe('design tokens', () => {
  it.each(REQUIRED)('defines %s', (name) => {
    expect(tokens.has(name)).toBe(true);
  });

  it('gives every theme-dependent color a light and a dark value', () => {
    const themeIndependent = new Set(['--color-text-on-accent']);
    const colors = [...tokens].filter(([name]) => name.startsWith('--color-') && !themeIndependent.has(name));
    expect(colors.length).toBeGreaterThan(10);
    for (const [name, value] of colors) {
      expect(value, name).toMatch(/^light-dark\(/);
    }
  });

  it('follows the OS scheme and lets data-theme force one', () => {
    expect(css).toMatch(/:root\s*\{\s*color-scheme:\s*light dark;/);
    expect(css).toMatch(/:root\[data-theme='light'\]\s*\{\s*color-scheme:\s*light;/);
    expect(css).toMatch(/:root\[data-theme='dark'\]\s*\{\s*color-scheme:\s*dark;/);
  });
});
