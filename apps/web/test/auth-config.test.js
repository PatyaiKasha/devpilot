import { describe, expect, it } from 'vitest';

import { AuthConfigError, resolveAuthConfig } from '../src/config/auth-config.js';

const URL_VALUE = 'https://abcdefgh.supabase.co';
const KEY = 'public-anon-key';

describe('resolveAuthConfig', () => {
  it('turns sign-in off when neither setting is present', () => {
    expect(resolveAuthConfig({})).toBeNull();
    expect(resolveAuthConfig({ url: ' ', anonKey: '' }, { nodeEnv: 'production' })).toBeNull();
  });

  it('returns the project origin and the trimmed key', () => {
    const config = resolveAuthConfig({ url: ` ${URL_VALUE}/ `, anonKey: ` ${KEY} ` }, { nodeEnv: 'production' });
    expect(config).toEqual({ url: URL_VALUE, anonKey: KEY });
    expect(Object.isFrozen(config)).toBe(true);
  });

  /** A legacy Supabase key: a JWT whose payload names its role. */
  const legacyKey = (role) =>
    ['{"alg":"HS256"}', JSON.stringify({ iss: 'supabase', role }), 'signature']
      .map((part) => Buffer.from(part).toString('base64url'))
      .join('.');

  it('accepts a publishable key and a legacy anon key', () => {
    for (const anonKey of ['sb_publishable_abc', legacyKey('anon')]) {
      expect(resolveAuthConfig({ url: URL_VALUE, anonKey }).anonKey).toBe(anonKey);
    }
  });

  it('refuses a secret or service-role key without echoing it', () => {
    for (const anonKey of ['sb_secret_abc', legacyKey('service_role')]) {
      let error;
      try {
        resolveAuthConfig({ url: URL_VALUE, anonKey });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(AuthConfigError);
      expect(error.message).toMatch(/never a secret or service-role key/);
      expect(error.message).not.toContain(anonKey);
    }
  });

  it('allows a local http Supabase outside production', () => {
    expect(resolveAuthConfig({ url: 'http://127.0.0.1:54321', anonKey: KEY }).url).toBe('http://127.0.0.1:54321');
  });

  it.each([
    ['only the URL', { url: URL_VALUE }, {}, /NEXT_PUBLIC_SUPABASE_ANON_KEY is required/],
    ['only the key', { anonKey: KEY }, {}, /NEXT_PUBLIC_SUPABASE_URL is required/],
    ['a relative URL', { url: 'abcdefgh', anonKey: KEY }, {}, /absolute URL/],
    ['another scheme', { url: 'ftp://abcdefgh.supabase.co', anonKey: KEY }, {}, /http or https/],
    ['http in production', { url: 'http://abcdefgh.supabase.co', anonKey: KEY }, { nodeEnv: 'production' }, /https in production/],
    ['credentials', { url: 'https://u:p@abcdefgh.supabase.co', anonKey: KEY }, {}, /credentials/],
    ['a query', { url: `${URL_VALUE}?x=1`, anonKey: KEY }, {}, /query/],
    ['a path', { url: `${URL_VALUE}/auth/v1`, anonKey: KEY }, {}, /without a path/],
  ])('rejects %s without echoing values', (_case, settings, options, message) => {
    let error;
    try {
      resolveAuthConfig(settings, options);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(AuthConfigError);
    expect(error.message).toMatch(message);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain('abcdefgh');
  });
});
