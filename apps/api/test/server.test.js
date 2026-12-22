import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SERVER = fileURLToPath(new URL('../src/server.js', import.meta.url));
// Never queried: the tests below stop at config or only call /health/live.
const DATABASE_URL = 'postgresql://no-database.invalid/devpilot_test';

/** Starts `src/server.js` with only the given env (no `.env` file is read). */
function startServer(env) {
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', (chunk) => (output.stdout += chunk));
  child.stderr.on('data', (chunk) => (output.stderr += chunk));
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, output, exited };
}

async function waitFor(predicate, timeoutMs = 10_000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe('server process', () => {
  it('fails fast with exit code 1 on invalid configuration', async () => {
    const { output, exited } = startServer({ API_PORT: 'not-a-port' });
    expect(await exited).toBe(1);
    expect(output.stderr).toContain('API_PORT');
    expect(output.stderr).not.toContain('not-a-port');
  });

  it('refuses to start in production without the Supabase issuer and audience', async () => {
    const { output, exited } = startServer({
      NODE_ENV: 'production',
      DATABASE_URL,
      DEV_AUTH_ACTOR_ID: '00000000-0000-4000-8000-000000000001',
      API_PORT: '0',
    });
    expect(await exited).toBe(1);
    expect(output.stderr).toContain('AUTH_ISSUER_URL');
    expect(output.stderr).toContain('AUTH_AUDIENCE');
    expect(output.stdout).not.toContain('Server listening');
  });

  it('refuses the dev auth adapter in production', async () => {
    const { output, exited } = startServer({
      NODE_ENV: 'production',
      DATABASE_URL,
      AUTH_ADAPTER: 'dev',
      DEV_AUTH_ACTOR_ID: '00000000-0000-4000-8000-000000000001',
      API_PORT: '0',
    });
    expect(await exited).toBe(1);
    expect(output.stderr).toContain('AUTH_ADAPTER');
    expect(output.stdout).not.toContain('Server listening');
  });

  it('refuses the local auth adapter on a non-loopback address', async () => {
    const { output, exited } = startServer({
      NODE_ENV: 'production',
      DATABASE_URL,
      AUTH_ADAPTER: 'local',
      API_HOST: '0.0.0.0',
      API_PORT: '0',
    });
    expect(await exited).toBe(1);
    expect(output.stderr).toContain('API_HOST');
    expect(output.stdout).not.toContain('Server listening');
  });

  it('refuses to start without DEV_AUTH_ACTOR_ID in development', async () => {
    const { output, exited } = startServer({ NODE_ENV: 'development', DATABASE_URL, API_PORT: '0' });
    expect(await exited).toBe(1);
    expect(output.stderr).toContain('DEV_AUTH_ACTOR_ID');
  });

  it('listens, serves health, and shuts down gracefully on SIGTERM', async () => {
    const { child, output, exited } = startServer({
      NODE_ENV: 'test',
      DATABASE_URL,
      DEV_AUTH_ACTOR_ID: '00000000-0000-4000-8000-000000000001',
      API_HOST: '127.0.0.1',
      API_PORT: '0',
      LOG_LEVEL: 'info',
    });
    try {
      await waitFor(() => /Server listening at (http:\/\/\S+)/.test(output.stdout));
      const [, address] = output.stdout.match(/Server listening at (http:\/\/[^"\s]+)/);
      const response = await fetch(`${address}/health/live`);
      expect(response.status).toBe(200);

      child.kill('SIGTERM');
      expect(await exited).toBe(0);
      expect(output.stdout).toContain('shutting down');
    } finally {
      child.kill('SIGKILL');
    }
  });

  it('starts in production with the Supabase adapter and answers 401 without a token', async () => {
    const { child, output, exited } = startServer({
      NODE_ENV: 'production',
      DATABASE_URL,
      // Never contacted: a request without a token is rejected before any key lookup.
      AUTH_ISSUER_URL: 'https://jwks.invalid/auth/v1',
      AUTH_AUDIENCE: 'authenticated',
      API_HOST: '127.0.0.1',
      API_PORT: '0',
      LOG_LEVEL: 'info',
    });
    try {
      await waitFor(() => /Server listening at (http:\/\/\S+)/.test(output.stdout));
      const [, address] = output.stdout.match(/Server listening at (http:\/\/[^"\s]+)/);
      const response = await fetch(`${address}/api/v1/projects`);
      expect(response.status).toBe(401);
      expect((await response.json()).error.code).toBe('UNAUTHORIZED');

      child.kill('SIGTERM');
      expect(await exited).toBe(0);
    } finally {
      child.kill('SIGKILL');
    }
  });
});
