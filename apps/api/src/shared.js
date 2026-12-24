// What the worker (apps/worker) reuses from the API, exported as
// `@devpilot/api/shared`: the owner of a local installation, the rules for
// project folders, the name of the worker's lock, and the settings both
// processes read. Nothing here starts a server or opens a connection.
export { LOCAL_ACTOR_ID } from './auth/local-auth-adapter.js';
export { isInside, resolveProjectPath } from './common/project-path.js';
export { workerLockName } from './common/worker-lock.js';
export { databaseUrlSchema, projectRootsSchema } from './config/env.js';
