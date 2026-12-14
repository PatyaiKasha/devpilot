import fp from 'fastify-plugin';

/**
 * Makes the database client available to route modules as `app.db`
 * (architecture §4.1, §5.4) and disconnects it when the app closes.
 * Only repositories use it: routes and services never import Prisma.
 *
 * The client connects lazily, on its first query, so building the app
 * (tests without a database, the OpenAPI export) never opens a connection.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ db: ReturnType<typeof import('@devpilot/database').createDbClient> }} options
 */
function databasePlugin(app, { db }, done) {
  app.decorate('db', db);
  app.addHook('onClose', async () => {
    await db.$disconnect();
  });
  done();
}

export default fp(databasePlugin, { name: 'database', fastify: '5.x' });

/** Readiness check: one round trip to PostgreSQL. Throws when it is unreachable. */
export function databaseReadinessCheck(db) {
  return async () => {
    await db.$queryRaw`SELECT 1`;
    return true;
  };
}
