// `pnpm --filter @devpilot/database db:reset:test`: wipe the `_test`
// database (TEST_DATABASE_URL, else DATABASE_URL) and apply all migrations.
import { getTestDatabaseUrl, resetTestDatabase } from '../src/testing.js';

const url = getTestDatabaseUrl();
await resetTestDatabase(url);
console.log('test database reset and migrated');
