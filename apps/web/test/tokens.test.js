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

/** The hex value of a color token in one theme. */
function themeColor(name, theme) {
  const value = tokens.get(name);
  const pair = value.match(/^light-dark\((#[\da-f]{3,6}),\s*(#[\da-f]{3,6})\)$/i);
  if (pair) return theme === 'light' ? pair[1] : pair[2];
  if (/^#[\da-f]{3,6}$/i.test(value)) return value;
  throw new Error(`${name} is not a hex color or a light-dark() pair of hex colors`);
}

/** WCAG relative-luminance contrast ratio of two hex colors. */
function contrast(first, second) {
  const luminance = (hex) => {
    let digits = hex.slice(1);
    if (digits.length === 3) digits = [...digits].map((digit) => digit + digit).join('');
    const [red, green, blue] = [0, 2, 4].map((index) => {
      const channel = Number.parseInt(digits.slice(index, index + 2), 16) / 255;
      return channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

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
  '--color-accent-text',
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

  // WCAG 2.2 AA: 4.5:1 for text, 3:1 for the focus ring.
  it.each([
    ['--color-text-primary', '--color-bg', 4.5],
    ['--color-text-primary', '--color-surface-elevated', 4.5],
    ['--color-text-secondary', '--color-bg', 4.5],
    ['--color-text-secondary', '--color-surface', 4.5],
    ['--color-text-tertiary', '--color-bg', 4.5],
    ['--color-text-tertiary', '--color-surface', 4.5],
    ['--color-text-tertiary', '--color-surface-elevated', 4.5],
    ['--color-text-tertiary', '--color-surface-hover', 4.5],
    ['--color-text-on-accent', '--color-accent', 4.5],
    ['--color-text-on-accent', '--color-accent-hover', 4.5],
    ['--color-accent-text', '--color-bg', 4.5],
    ['--color-accent-text', '--color-surface', 4.5],
    ['--color-success', '--color-success-subtle', 4.5],
    ['--color-warning', '--color-warning-subtle', 4.5],
    ['--color-danger', '--color-danger-subtle', 4.5],
    ['--color-info', '--color-info-subtle', 4.5],
    // Badges (neutral, accent) and form errors.
    ['--color-text-secondary', '--color-surface-active', 4.5],
    ['--color-accent-text', '--color-accent-subtle', 4.5],
    ['--color-danger', '--color-surface-elevated', 4.5],
    ['--color-focus-ring', '--color-bg', 3],
    ['--color-focus-ring', '--color-surface', 3],
  ])('%s on %s has at least %s:1 contrast in both themes', (foreground, background, minimum) => {
    for (const theme of ['light', 'dark']) {
      const ratio = contrast(themeColor(foreground, theme), themeColor(background, theme));
      expect(ratio, `${theme}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('follows the OS scheme and lets data-theme force one', () => {
    expect(css).toMatch(/:root\s*\{\s*color-scheme:\s*light dark;/);
    expect(css).toMatch(/:root\[data-theme='light'\]\s*\{\s*color-scheme:\s*light;/);
    expect(css).toMatch(/:root\[data-theme='dark'\]\s*\{\s*color-scheme:\s*dark;/);
  });
});
