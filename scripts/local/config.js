// Settings of the local installation (ADR-003, docs/05-LOCAL_INSTALLATION.md).
// They come from `.env.production` only: neither the shell nor the development
// `.env` can point the installation at another database.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const ENV_FILE = path.join(ROOT, '.env.production');
export const ENV_TEMPLATE = path.join(ROOT, '.env.production.example');

/** The address of the web app: fixed by ADR-003. */
export const WEB_PORT = 3000;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

/** Where the web build of the installation lives, under `apps/web`. */
export const WEB_DIST_DIR = '.next-local';

export const CONTAINER_ENGINES = ['docker', 'podman'];

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Databases of `compose.yaml` that belong to development or PostgreSQL itself. */
const OTHER_DATABASES = new Set(['devpilot', 'postgres', 'template0', 'template1']);
const SQL_NAME = /^[a-z][a-z0-9_]{0,49}$/; // 63 at most in PostgreSQL, and a restore adds a suffix

/** A problem the user can fix. The scripts print its message without a stack. */
export class InstallError extends Error {
  name = 'InstallError';
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Validates the settings. Messages name the variable, never its value. */
export function parseSettings(values, { home = homedir() } = {}) {
  const problems = [];

  const database = parseUrl(values.DATABASE_URL);
  const databaseName = database?.pathname.slice(1) ?? '';
  if (!database || !['postgres:', 'postgresql:'].includes(database.protocol)) {
    problems.push('DATABASE_URL: must be a postgresql:// connection URL');
  } else {
    if (!LOOPBACK_HOSTS.has(database.hostname)) problems.push('DATABASE_URL: must point to this computer (127.0.0.1)');
    if (!SQL_NAME.test(databaseName) || !SQL_NAME.test(database.username)) {
      problems.push('DATABASE_URL: user and database names must be lowercase letters, digits and _');
    }
    if (OTHER_DATABASES.has(databaseName) || databaseName.endsWith('_test')) {
      problems.push('DATABASE_URL: real data needs its own database, not the development or a _test one');
    }
  }

  if (values.AUTH_ADAPTER !== 'local') problems.push('AUTH_ADAPTER: must be local (ADR-003)');

  const apiBaseUrl = parseUrl(values.NEXT_PUBLIC_API_BASE_URL);
  if (!apiBaseUrl || !LOOPBACK_HOSTS.has(apiBaseUrl.hostname) || apiBaseUrl.port !== values.API_PORT) {
    problems.push('NEXT_PUBLIC_API_BASE_URL: must be the API on this computer, with the port of API_PORT');
  }

  const engine = values.CONTAINER_ENGINE || null;
  if (engine && !CONTAINER_ENGINES.includes(engine)) {
    problems.push(`CONTAINER_ENGINE: must be ${CONTAINER_ENGINES.join(' or ')}`);
  }

  const dataDir = values.DEVPILOT_DATA_DIR || path.join(home, '.local', 'share', 'devpilot');
  if (!path.isAbsolute(dataDir)) problems.push('DEVPILOT_DATA_DIR: must be an absolute path');

  const copyDir = values.BACKUP_COPY_DIR || null;
  if (copyDir && !path.isAbsolute(copyDir)) problems.push('BACKUP_COPY_DIR: must be an absolute path');

  if (problems.length > 0) {
    throw new InstallError(`Invalid .env.production:\n${problems.map((line) => `  - ${line}`).join('\n')}`);
  }
  return Object.freeze({
    values: Object.freeze({ ...values }),
    database: Object.freeze({ name: databaseName, user: database.username }),
    apiPort: Number(values.API_PORT),
    apiOrigin: apiBaseUrl.origin,
    engine,
    logsDir: path.join(dataDir, 'logs'),
    backupsDir: path.join(dataDir, 'backups'),
    copyDir,
  });
}

export function loadSettings() {
  if (!existsSync(ENV_FILE)) {
    throw new InstallError('DevPilot is not installed here yet. Run: pnpm local:install');
  }
  return parseSettings(parseEnv(readFileSync(ENV_FILE, 'utf8')));
}

/** Settings that only the API gets (ADR-006, ADR-007); the other processes see them empty. */
const API_ONLY = [
  'DEVPILOT_GITHUB_TOKEN',
  'DEVPILOT_JIRA_SITE',
  'DEVPILOT_JIRA_CLOUD_ID',
  'DEVPILOT_JIRA_EMAIL',
  'DEVPILOT_JIRA_TOKEN',
];

/**
 * The environment of every process of the installation: the shell's, with all
 * DevPilot variables (those of `.env.example`) taken from the settings. One
 * that the settings do not have becomes empty, which counts as unset and keeps
 * the loaders of the root `.env` from filling it in. `forApi` keeps the
 * settings that only the API gets.
 */
export function installationEnv(settings, { shell = process.env, template, forApi = false } = {}) {
  const known = Object.keys(parseEnv(template ?? readFileSync(path.join(ROOT, '.env.example'), 'utf8')));
  return {
    ...shell,
    ...Object.fromEntries(known.map((key) => [key, ''])),
    ...settings.values,
    ...(forApi ? {} : Object.fromEntries(API_ONLY.map((key) => [key, '']))),
    // Migrations use the same database; prisma.config.js prefers DIRECT_URL.
    DIRECT_URL: settings.values.DATABASE_URL,
    NODE_ENV: 'production',
    DEVPILOT_WEB_DIST_DIR: WEB_DIST_DIR,
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

/** Sets `key` in the text of an env file, keeping everything else as it is. */
export function setEnvValue(text, key, value) {
  const line = new RegExp(`^${key}=.*$`, 'm');
  if (line.test(text)) return text.replace(line, () => `${key}=${value}`);
  return `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${key}=${value}\n`;
}
