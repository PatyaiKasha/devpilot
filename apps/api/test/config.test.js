import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../src/config/env.js';

const DATABASE_URL = 'postgresql://devpilot:devpilot@localhost:5432/devpilot_test';

describe('loadConfig', () => {
  it('applies defaults when variables are unset or empty', () => {
    const config = loadConfig({ API_PORT: '', WEB_ORIGIN: '', DATABASE_URL });
    expect(config).toEqual({
      nodeEnv: 'development',
      isProduction: false,
      host: '127.0.0.1',
      port: 4000,
      logLevel: 'info',
      corsOrigins: [],
      trustedProxies: [],
      rateLimit: { max: 300, searchMax: 120 },
      projectRoots: [],
      databaseUrl: DATABASE_URL,
      gitHubToken: null,
      jira: { site: null, cloudId: null, email: null, token: null },
      auth: { adapter: 'dev', devActorId: null, issuer: null, audience: null },
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('reads valid values and a comma-separated origin allowlist', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      API_HOST: '127.0.0.1',
      API_PORT: '8080',
      LOG_LEVEL: 'warn',
      WEB_ORIGIN: 'https://app.example.com, https://admin.example.com:8443',
      TRUST_PROXY: 'loopback, 10.0.0.0/8,2001:db8::1',
      RATE_LIMIT_MAX: '50',
      RATE_LIMIT_SEARCH_MAX: '10',
      DATABASE_URL,
    });
    expect(config).toMatchObject({
      nodeEnv: 'production',
      isProduction: true,
      host: '127.0.0.1',
      port: 8080,
      logLevel: 'warn',
      corsOrigins: ['https://app.example.com', 'https://admin.example.com:8443'],
      trustedProxies: ['loopback', '10.0.0.0/8', '2001:db8::1'],
      rateLimit: { max: 50, searchMax: 10 },
    });
  });

  it('accepts http origins in production only for loopback', () => {
    const WEB_ORIGIN = 'https://app.example.com,http://app.example.com';
    expect(loadConfig({ WEB_ORIGIN, DATABASE_URL }).corsOrigins).toHaveLength(2);
    for (const origin of ['http://app.example.com', 'http://192.168.1.10:3000', 'http://localhost.example.com']) {
      expect(() => loadConfig({ NODE_ENV: 'production', WEB_ORIGIN: origin, DATABASE_URL })).toThrow(
        /WEB_ORIGIN: must use https in production/,
      );
    }
    const loopback = ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000'];
    expect(
      loadConfig({ NODE_ENV: 'production', WEB_ORIGIN: loopback.join(','), DATABASE_URL }).corsOrigins,
    ).toEqual(loopback);
  });

  it('reads PROJECT_ROOTS and refuses relative paths and the file system root', () => {
    expect(loadConfig({ PROJECT_ROOTS: '/srv/work, /data/projects,', DATABASE_URL }).projectRoots).toEqual([
      '/srv/work',
      '/data/projects',
    ]);
    for (const PROJECT_ROOTS of ['work', '~/work', '/', '//', '/srv/..', '/srv/work,.']) {
      expect(() => loadConfig({ PROJECT_ROOTS, DATABASE_URL }), PROJECT_ROOTS).toThrow(/PROJECT_ROOTS\S*: must list absolute paths/);
    }
  });

  it('reads the Jira settings one by one, and never repeats a wrong value', () => {
    const settings = {
      DEVPILOT_JIRA_SITE: 'https://example.atlassian.net',
      DEVPILOT_JIRA_CLOUD_ID: '11111111-2222-4333-8444-555555555555',
      DEVPILOT_JIRA_EMAIL: 'owner@example.org',
      DEVPILOT_JIRA_TOKEN: ' ATATTinvented-_=0A ',
    };
    expect(loadConfig({ ...settings, DATABASE_URL }).jira).toEqual({
      site: settings.DEVPILOT_JIRA_SITE,
      cloudId: settings.DEVPILOT_JIRA_CLOUD_ID,
      email: settings.DEVPILOT_JIRA_EMAIL,
      token: 'ATATTinvented-_=0A',
    });
    expect(loadConfig({ DEVPILOT_JIRA_TOKEN: 'x', DATABASE_URL }).jira).toEqual({ site: null, cloudId: null, email: null, token: 'x' });
    for (const [name, value] of [
      ['DEVPILOT_JIRA_SITE', 'https://example.atlassian.net/wrong'],
      ['DEVPILOT_JIRA_SITE', 'https://wrong.example.org'],
      ['DEVPILOT_JIRA_CLOUD_ID', '../wrong'],
      ['DEVPILOT_JIRA_EMAIL', 'wrong:x@example.org'],
      ['DEVPILOT_JIRA_TOKEN', 'wrong value'],
    ]) {
      const load = () => loadConfig({ ...settings, [name]: value, DATABASE_URL });
      expect(load).toThrow(new RegExp(`${name}: must be`));
      expect(load).not.toThrow(/wrong/);
    }
  });

  it('reads DEVPILOT_GITHUB_TOKEN, ignores GITHUB_TOKEN and never repeats a wrong value', () => {
    expect(loadConfig({ DEVPILOT_GITHUB_TOKEN: ' github_pat_Invented1 ', DATABASE_URL }).gitHubToken).toBe('github_pat_Invented1');
    expect(loadConfig({ GITHUB_TOKEN: 'other', DEVPILOT_GITHUB_TOKEN: '', DATABASE_URL }).gitHubToken).toBeNull();
    const load = () => loadConfig({ DEVPILOT_GITHUB_TOKEN: 'wrong value', DATABASE_URL });
    expect(load).toThrow(/DEVPILOT_GITHUB_TOKEN: must be a GitHub token/);
    expect(load).not.toThrow(/wrong value/);
  });

  it('reads DEV_AUTH_ACTOR_ID', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(loadConfig({ DEV_AUTH_ACTOR_ID: id, DATABASE_URL }).auth.devActorId).toBe(id);
  });

  it('defaults AUTH_ADAPTER to supabase in production and to dev elsewhere', () => {
    expect(loadConfig({ NODE_ENV: 'production', DATABASE_URL }).auth.adapter).toBe('supabase');
    expect(loadConfig({ NODE_ENV: 'test', DATABASE_URL }).auth.adapter).toBe('dev');
    expect(loadConfig({ NODE_ENV: 'test', AUTH_ADAPTER: 'supabase', DATABASE_URL }).auth.adapter).toBe('supabase');
  });

  it('reads the Supabase issuer and audience', () => {
    const config = loadConfig({
      AUTH_ADAPTER: 'supabase',
      AUTH_ISSUER_URL: ' https://project.supabase.co/auth/v1 ',
      AUTH_AUDIENCE: 'authenticated',
      DATABASE_URL,
    });
    expect(config.auth).toEqual({
      adapter: 'supabase',
      devActorId: null,
      issuer: 'https://project.supabase.co/auth/v1',
      audience: 'authenticated',
    });
  });

  it('ignores variables the API does not own', () => {
    expect(() => loadConfig({ DATABASE_URL, DIRECT_URL: 'x', SOMETHING_ELSE: 'y' })).not.toThrow();
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  it.each([
    ['DATABASE_URL', 'mysql://root:secret@db/devpilot'],
    ['DATABASE_URL', 'not a url'],
    ['NODE_ENV', 'staging'],
    ['API_PORT', 'not-a-port'],
    ['API_PORT', '70000'],
    ['API_PORT', '4000.5'],
    ['LOG_LEVEL', 'verbose'],
    ['WEB_ORIGIN', 'http://localhost:3000/'],
    ['WEB_ORIGIN', 'https://app.example.com/path'],
    ['WEB_ORIGIN', 'ftp://files.example.com'],
    ['WEB_ORIGIN', '*'],
    ['TRUST_PROXY', 'true'],
    ['TRUST_PROXY', 'proxy.internal'],
    ['TRUST_PROXY', '0.0.0.0/0'],
    ['TRUST_PROXY', '10.0.0.0/33'],
    ['RATE_LIMIT_MAX', '0'],
    ['RATE_LIMIT_MAX', 'unlimited'],
    ['RATE_LIMIT_SEARCH_MAX', '1.5'],
    ['DEV_AUTH_ACTOR_ID', 'not-a-uuid'],
    ['DEV_AUTH_ACTOR_ID', '00000000000040008000000000000001'],
    ['AUTH_ADAPTER', 'basic'],
    ['AUTH_ISSUER_URL', 'not a url'],
    ['AUTH_ISSUER_URL', 'https://ref.supabase.co/auth/v1/'],
    ['AUTH_ISSUER_URL', 'https://user:pw@ref.supabase.co/auth/v1'],
    ['AUTH_ISSUER_URL', 'https://ref.supabase.co/auth/v1?x=1'],
    ['AUTH_ISSUER_URL', 'ftp://ref.supabase.co/auth/v1'],
  ])('fails fast on invalid %s=%s, naming the variable but not the value', (key, value) => {
    let error;
    try {
      loadConfig({ DATABASE_URL, [key]: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain(key);
    expect(error.message).not.toContain(value);
  });
});
