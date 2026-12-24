/**
 * The name of the PostgreSQL advisory lock that the running worker of an
 * owner holds (`hashtextextended(name, 0)` is its key). The worker takes it
 * (apps/worker); the API only looks for it (D-020).
 */
export const workerLockName = (ownerId) => `devpilot-worker:${ownerId}`;
