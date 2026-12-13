// Prisma CLI configuration. Since Prisma 7 the connection URL lives here,
// not in schema.prisma, and .env is not loaded automatically.
import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const rootEnv = new URL('../../.env', import.meta.url);
// Variables already set in the environment win over .env.
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node --env-file-if-exists=../../.env scripts/seed.js',
  },
  datasource: {
    // DIRECT_URL: the non-pooled connection for migrations, when a host needs one.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
