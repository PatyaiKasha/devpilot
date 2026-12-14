// Loads the monorepo's root .env into process.env (used by next.config.js).
// Next.js reads .env files from apps/web only; the repository keeps one .env
// at the root (see .env.example). Variables that are already set (shell, CI)
// win over the file.
import { existsSync } from 'node:fs';

export const ROOT_ENV_FILE = new URL('../../../../.env', import.meta.url);

/** Loads `file` if it exists. Returns true when a file was loaded. */
export function loadRootEnv(file = ROOT_ENV_FILE) {
  if (!existsSync(file)) return false;
  process.loadEnvFile(file);
  return true;
}
