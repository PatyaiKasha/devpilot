// CSS Modules only (no styled-components). `:global`/`:local` and `composes`
// are CSS Modules syntax, so they are allowed explicitly.
export default {
  extends: ['stylelint-config-standard'],
  ignoreFiles: ['**/node_modules/**', '**/.next/**', '**/.next-local/**', '**/dist/**', 'handoff/**'],
  rules: {
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global', 'local'] }],
    'property-no-unknown': [true, { ignoreProperties: ['composes'] }],
    'selector-class-pattern': null,
  },
  overrides: [
    {
      // Feature styles use the semantic tokens (apps/web/src/styles/tokens.css),
      // never raw colors.
      files: ['apps/web/**/*.module.css'],
      rules: {
        'color-no-hex': true,
        'color-named': 'never',
        'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch'],
      },
    },
  ],
};
