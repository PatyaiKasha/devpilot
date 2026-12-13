// Root ESLint flat config. App/package-specific rules (React, Next.js) are
// added by the workspaces that need them (see issues #13, #10).
import js from '@eslint/js';
import globals from 'globals';
import unicorn from 'eslint-plugin-unicorn';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'handoff/**',
      '**/generated/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
    plugins: { unicorn },
    rules: {
      // Project convention: kebab-case file names. Next.js special files
      // (_app.js, _document.js) and dynamic routes ([projectId].js) are allowed.
      'unicorn/filename-case': [
        'error',
        { case: 'kebabCase', ignore: [/^_/, /^\[.+\]\.jsx?$/] },
      ],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
];
