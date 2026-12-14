import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Source files are .js with JSX (Next.js convention): compile them as JSX.
  oxc: {
    include: /\.js$/,
    exclude: /node_modules/,
    lang: 'jsx',
    jsx: { runtime: 'automatic' },
  },
  test: {
    include: ['test/**/*.test.js'],
    // Configuration tests run in Node; component tests opt into jsdom with
    // a `// @vitest-environment jsdom` comment.
    environment: 'node',
    setupFiles: ['test/setup.js'],
  },
});
