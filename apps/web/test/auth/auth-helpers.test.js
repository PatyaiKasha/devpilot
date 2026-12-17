import { describe, expect, it, vi } from 'vitest';

import { endSession, getAccessToken } from '../../src/auth/auth-client.js';
import { safeNextPath } from '../../src/auth/safe-next-path.js';
import { signInErrorMessage } from '../../src/features/auth/sign-in-error.js';

describe('safeNextPath', () => {
  it.each(['/', '/projects', '/tasks?taskId=1', '/knowledge/abc#top'])('keeps the in-app path %s', (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    undefined,
    '',
    'projects',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'https://evil.example/',
    'javascript:alert(1)',
    '/sign-in',
    '/sign-in?next=/x',
  ])('falls back to the Overview for %j', (value) => {
    expect(safeNextPath(value)).toBe('/');
  });

  it('uses the first value of a repeated parameter', () => {
    expect(safeNextPath(['/tasks', '//evil.example'])).toBe('/tasks');
  });
});

describe('access token and session end', () => {
  const clientWith = (session) => ({
    auth: {
      getSession: vi.fn(async () => ({ data: { session }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  });

  it('reads the access token of the current session', async () => {
    expect(await getAccessToken(clientWith({ access_token: 'a.b.c' }))).toBe('a.b.c');
    expect(await getAccessToken(clientWith(null))).toBeNull();
    expect(await getAccessToken(null)).toBeNull();
  });

  it('ends only the local session', async () => {
    const client = clientWith(null);
    await endSession(client);
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    await expect(endSession(null)).resolves.toBeUndefined();
  });
});

describe('signInErrorMessage', () => {
  it.each([
    [{ status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' }, 'The email or password is incorrect.'],
    [{ status: 422, message: 'Email not confirmed' }, 'The email or password is incorrect.'],
    [{ status: 429 }, 'Too many sign-in attempts. Wait a minute and try again.'],
    [{ status: 0, name: 'AuthRetryableFetchError' }, 'Sign-in failed. Check your connection and try again.'],
    [new Error('Sign-in is not available'), 'Sign-in failed. Check your connection and try again.'],
  ])('maps %j without showing the Supabase text', (error, message) => {
    expect(signInErrorMessage(error)).toBe(message);
  });
});
