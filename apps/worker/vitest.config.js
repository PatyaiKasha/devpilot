import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.js'],
    // These tests start processes (Git, a fake CLI), slow on a busy machine.
    testTimeout: 30_000,
  },
});
