// Root ESLint flat config. React and Next.js rules apply to apps/web only.
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import unicorn from 'eslint-plugin-unicorn';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/.next-local/**',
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
      // (_app.js, _document.js) and dynamic route files and folders
      // ([projectId].js, [projectId]/) are allowed: Next.js takes the route
      // parameter name from them.
      'unicorn/filename-case': [
        'error',
        { case: 'kebabCase', ignore: [/^_/, /^\[\w+\](\.jsx?)?$/] },
      ],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  // Web app: browser code with JSX, React hooks rules, Next.js rules.
  {
    files: ['apps/web/**/*.{js,jsx}'],
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    settings: { next: { rootDir: 'apps/web/' } },
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
];
