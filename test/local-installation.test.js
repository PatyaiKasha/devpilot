// The scripts of the local installation (scripts/local/). Containers are
// replaced by a fake `run`, so nothing here touches a real database.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ENV_TEMPLATE, InstallError, installationEnv, parseSettings, setEnvValue } from '../scripts/local/config.js';
import { assertNotRunning, isHealthy, waitUntilHealthy, workerState } from '../scripts/local/health.js';
import { backupDatabase, detectEngine, ensureDatabase, startPostgres } from '../scripts/local/postgres.js';
import { installationProcesses, startProcess, stopProcess, watchProcesses } from '../scripts/local/processes.js';

const TEMPLATE = parseEnv(readFileSync(ENV_TEMPLATE, 'utf8'));
const settingsWith = (overrides = {}) => parseSettings({ ...TEMPLATE, ...overrides }, { home: '/home/someone' });

/** Records the commands; `answer(command, args, options)` may return a result or throw. */
function fakeRun(answer = () => undefined) {
  const calls = [];
  const run = (command, args, options = {}) => {
    calls.push([command, ...args].join(' '));
    return { ok: true, stdout: '', ...answer(command, args, options) };
  };
  return { run, calls };
}

describe('settings', () => {
  it('accepts the template as it is', () => {
    expect(settingsWith()).toMatchObject({
      database: { name: 'devpilot_production', user: 'devpilot' },
      apiPort: 4000,
      apiOrigin: 'http://127.0.0.1:4000',
      engine: null,
      logsDir: '/home/someone/.local/share/devpilot/logs',
      backupsDir: '/home/someone/.local/share/devpilot/backups',
    });
  });

  it.each([
    ['DATABASE_URL', ''],
    ['DATABASE_URL', 'mysql://devpilot@127.0.0.1/devpilot_production'],
    ['DATABASE_URL', 'postgresql://devpilot:pw@127.0.0.1:5432/devpilot'],
    ['DATABASE_URL', 'postgresql://devpilot:pw@127.0.0.1:5432/devpilot_test'],
    ['DATABASE_URL', 'postgresql://devpilot:pw@db.example.com:5432/devpilot_production'],
    ['DATABASE_URL', "postgresql://devpilot:pw@127.0.0.1:5432/x';drop"],
    ['AUTH_ADAPTER', 'supabase'],
    ['AUTH_ADAPTER', ''],
    ['NEXT_PUBLIC_API_BASE_URL', 'https://api.example.com/api/v1'],
    ['NEXT_PUBLIC_API_BASE_URL', 'http://127.0.0.1:4001/api/v1'],
    ['CONTAINER_ENGINE', 'lxc'],
    ['DEVPILOT_DATA_DIR', 'relative/dir'],
    ['BACKUP_COPY_DIR', 'relative/dir'],
  ])('refuses %s=%s', (key, value) => {
    expect(() => settingsWith({ [key]: value })).toThrow(InstallError);
    expect(() => settingsWith({ [key]: value })).toThrow(key);
  });

  it('take precedence over the shell and blank out what they do not set', () => {
    const env = installationEnv(settingsWith(), {
      shell: {
        PATH: '/bin',
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://dev',
        DIRECT_URL: 'postgresql://dev',
        NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co',
        TRUST_PROXY: 'loopback',
      },
    });
    expect(env).toMatchObject({
      PATH: '/bin',
      NODE_ENV: 'production',
      AUTH_ADAPTER: 'local',
      DATABASE_URL: TEMPLATE.DATABASE_URL,
      DIRECT_URL: TEMPLATE.DATABASE_URL,
      NEXT_PUBLIC_SUPABASE_URL: '',
      TRUST_PROXY: '',
      DEV_AUTH_ACTOR_ID: '',
      DEVPILOT_WEB_DIST_DIR: '.next-local',
    });
  });

  it('gives the Jira settings to the API only', () => {
    const jira = Object.fromEntries(['SITE', 'CLOUD_ID', 'EMAIL', 'TOKEN'].map((name) => [`DEVPILOT_JIRA_${name}`, `invented-${name}`]));
    const settings = settingsWith(jira);
    expect(installationEnv(settings, { shell: {}, forApi: true })).toMatchObject(jira);
    const others = installationEnv(settings, { shell: {} });
    for (const name of Object.keys(jira)) expect(others[name]).toBe('');
  });

  it('gives the GitHub token to the API only', () => {
    const settings = settingsWith({ DEVPILOT_GITHUB_TOKEN: 'invented-token' });
    const shell = { DEVPILOT_GITHUB_TOKEN: 'from-the-shell' };
    expect(installationEnv(settings, { shell, forApi: true }).DEVPILOT_GITHUB_TOKEN).toBe('invented-token');
    expect(installationEnv(settings, { shell }).DEVPILOT_GITHUB_TOKEN).toBe('');
    expect(installationEnv(settingsWith(), { shell, forApi: true }).DEVPILOT_GITHUB_TOKEN).toBe('');
  });

  it('setEnvValue changes one line only', () => {
    expect(setEnvValue('# A=1\nA=\nB=2\n', 'A', 'x$&')).toBe('# A=1\nA=x$&\nB=2\n');
    expect(setEnvValue('B=2', 'A', '1')).toBe('B=2\nA=1\n');
  });
});

describe('PostgreSQL', () => {
  const settings = settingsWith({ CONTAINER_ENGINE: 'podman' });

  it('uses the first container engine that works', () => {
    expect(detectEngine(fakeRun().run)).toBe('docker');
    expect(detectEngine(fakeRun((command) => ({ ok: command === 'podman' })).run)).toBe('podman');
    expect(() => detectEngine(fakeRun(() => ({ ok: false })).run)).toThrow(InstallError);
  });

  it('activates the Podman socket before compose needs it', () => {
    const { run, calls } = fakeRun();
    startPostgres('podman', run);
    expect(calls).toEqual(['systemctl --user start podman.socket', 'podman compose up -d --wait postgres']);
  });

  it('creates the database only when it is missing', () => {
    const existing = fakeRun(() => ({ stdout: '1\n' }));
    expect(ensureDatabase(settings, existing.run)).toBe(false);
    expect(existing.calls).toHaveLength(1);

    const missing = fakeRun();
    expect(ensureDatabase(settings, missing.run)).toBe(true);
    expect(missing.calls[1]).toBe('podman compose exec -T postgres createdb -U devpilot devpilot_production');
  });

  describe('backup', () => {
    let dir;
    beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'devpilot-backup-'))));
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const target = () => ({ ...settings, backupsDir: path.join(dir, 'backups') });
    const now = new Date('2026-12-22T10:20:30.456Z');

    it('writes a dump that only the user can read', () => {
      const { run, calls } = fakeRun((_command, args, { stdout }) => void (args.includes('pg_dump') && writeSync(stdout, 'dump')));
      const file = backupDatabase(target(), { run, now });
      expect(path.basename(file)).toBe('devpilot_production-20261222T102030Z.dump');
      expect(readFileSync(file, 'utf8')).toBe('dump');
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
      expect(calls).toEqual([
        'podman compose exec -T postgres pg_dump -U devpilot -Fc devpilot_production',
        'podman compose exec -T postgres pg_restore --list',
      ]);
    });

    it('does not keep a dump that PostgreSQL cannot read', () => {
      const { run } = fakeRun((_command, args) => ({ ok: !args.includes('--list') }));
      expect(() => backupDatabase(target(), { run, now })).toThrow(/not a readable/);
      expect(readdirSync(target().backupsDir)).toEqual([]);
    });

    it('leaves no file behind when the dump fails, and reports it', () => {
      const { run } = fakeRun((_command, _args, { stdout }) => {
        writeSync(stdout, 'half');
        throw new InstallError('pg_dump failed');
      });
      expect(() => backupDatabase(target(), { run, now })).toThrow('pg_dump failed');
      expect(readdirSync(target().backupsDir)).toEqual([]);
    });
  });
});

describe('health', () => {
  let server;
  let status;
  let body;
  let url;
  beforeEach(async () => {
    status = 200;
    body = '';
    server = http.createServer((_request, response) => response.writeHead(status).end(body));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}/`;
  });
  afterEach(() => new Promise((resolve) => server.close(resolve)));

  it('needs a successful answer', async () => {
    expect(await isHealthy(url)).toBe(true);
    status = 503;
    expect(await isHealthy(url)).toBe(false);
  });

  it('reports the worker, or that its state is unknown', async () => {
    const read = () => workerState({ apiOrigin: new URL(url).origin });
    body = JSON.stringify({ data: { running: true } });
    expect(await read()).toBe('running');
    body = JSON.stringify({ data: { running: false } });
    expect(await read()).toBe('not running');
    // An API without the endpoint, and something that is not the API.
    for (body of [JSON.stringify({ error: { code: 'RESOURCE_NOT_FOUND' } }), '{"data":{}}', '<html>', 'null']) expect(await read()).toBe('unknown');
    expect(await workerState({ apiOrigin: 'http://127.0.0.1:1' })).toBe('unknown');
  });

  it('waits until the service is ready, and gives up at the deadline', async () => {
    status = 503;
    const checks = [{ name: 'API', url }];
    await expect(waitUntilHealthy(checks, { timeoutMs: 50, intervalMs: 10 })).rejects.toThrow('API did not become ready');
    setTimeout(() => (status = 200), 50);
    await waitUntilHealthy(checks, { timeoutMs: 5000, intervalMs: 10 });
  });

  it('refuses to start while the port is in use', async () => {
    await expect(assertNotRunning({ apiPort: server.address().port })).rejects.toThrow(/in use/);
  });
});

describe('processes', () => {
  let logsDir;
  let started;
  beforeEach(() => {
    logsDir = mkdtempSync(path.join(tmpdir(), 'devpilot-logs-'));
    started = [];
  });
  afterEach(async () => {
    for (const { child } of started) child.kill('SIGKILL');
    await Promise.all(started.map(({ exited }) => exited));
    rmSync(logsDir, { recursive: true, force: true });
  });

  function start(code, spec = {}) {
    const args = ['-e', code];
    const item = startProcess({ name: 'x', args, cwd: logsDir, required: true, stopTimeoutMs: 10_000, ...spec }, { env: process.env, logsDir });
    started.push(item);
    return item;
  }
  const FOREVER = 'setInterval(() => {}, 1000)';

  it('are the API, the web app and, on Linux only, the worker, which DevPilot can do without', () => {
    const list = (platform) => installationProcesses(platform).map(({ name, required }) => [name, required]);
    expect(list('linux')).toEqual([['api', true], ['web', true], ['worker', false]]);
    expect(list('darwin')).toEqual([['api', true], ['web', true]]);
    for (const { cwd, args } of installationProcesses('linux')) expect(existsSync(path.join(cwd, args[0]))).toBe(true);
  });

  it('go on when the worker ends, and report it; a required one ends the wait', async () => {
    const optional = [];
    const api = start(FOREVER, { name: 'api' });
    const worker = start('process.exitCode = 1', { name: 'worker', required: false });
    const first = watchProcesses([api, worker], (item) => optional.push(item.name));
    let ended = null;
    first.then((item) => (ended = item.name));
    await worker.exited;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(optional).toEqual(['worker']);
    expect(ended).toBe(null);
    api.child.kill('SIGKILL');
    expect((await first).name).toBe('api');
  });

  it('get time to stop, and are killed when they do not', async () => {
    const good = start(`process.on('SIGTERM', () => setTimeout(() => { console.log('bye'); process.exit(0); }, 100)); console.log('up'); ${FOREVER}`);
    const bad = start(`process.on('SIGTERM', () => {}); console.log('up'); ${FOREVER}`, { name: 'bad', stopTimeoutMs: 200 });
    await vi.waitFor(() => { for (const { logFile } of [good, bad]) expect(readFileSync(logFile, 'utf8')).toBe('up\n'); }, 5000);
    await Promise.all([stopProcess(good), stopProcess(bad)]);
    expect(readFileSync(good.logFile, 'utf8')).toBe('up\nbye\n');
    expect(bad.child.signalCode).toBe('SIGKILL');
  });
});
