/**
 * Operational health endpoints, outside `/api/v1` (architecture §15.3).
 * They are not part of the business API: no auth, no envelope, and no
 * infrastructure details. `503` is allowed here only.
 *
 * `readinessChecks` are async functions that throw or return false when a
 * required dependency is unavailable (the database check arrives with the
 * database plugin).
 */
export default function healthRoutes(app, { readinessChecks = [] }, done) {
  app.get('/health/live', () => ({ status: 'ok' }));

  app.get('/health/ready', async (request, reply) => {
    const results = await Promise.allSettled(readinessChecks.map((check) => check()));
    const failed = results.filter((r) => r.status === 'rejected' || r.value === false);
    if (failed.length > 0) {
      for (const result of failed) {
        request.log.warn({ err: result.reason }, 'readiness check failed');
      }
      return reply.code(503).send({ status: 'unavailable' });
    }
    return { status: 'ok' };
  });

  done();
}
