// DB client factory. Callers (apps/api repositories, seeds, tests) get a
// PrismaClient bound to a PostgreSQL connection through the `pg` driver
// adapter. Prisma records stay inside the persistence layer: mappers turn
// them into contract DTOs (docs/03-BACKEND_ARCHITECTURE.md §8.5), and
// @devpilot/contracts never imports this package.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/client/index.js';

/**
 * @param {object} [options]
 * @param {string} [options.connectionString] PostgreSQL URL; defaults to DATABASE_URL.
 * @param {Array<'query'|'info'|'warn'|'error'>} [options.log] Prisma log levels.
 */
export function createDbClient({ connectionString = process.env.DATABASE_URL, log } = {}) {
  if (!connectionString) {
    throw new Error('createDbClient: no connection string (set DATABASE_URL)');
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter, ...(log ? { log } : {}) });
}
