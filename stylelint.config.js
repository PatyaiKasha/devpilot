// CSS Modules only (no styled-components). `:global`/`:local` and `composes`
// are CSS Modules syntax, so they are allowed explicitly.
export default {
  extends: ['stylelint-config-standard'],
  ignoreFiles: ['**/node_modules/**', '**/.next/**', '**/dist/**', 'handoff/**'],
  rules: {
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global', 'local'] }],
    'property-no-unknown': [true, { ignoreProperties: ['composes'] }],
    'selector-class-pattern': null,
  },
};
