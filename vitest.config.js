// Repository-level tests (root `test/`), e.g. the Claude Code hooks.
// Workspace packages run their own Vitest configs via `pnpm -r test`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    // Many of these tests start processes (ESLint, Prisma, containers), slow on a busy machine.
    testTimeout: 30_000,
  },
});
