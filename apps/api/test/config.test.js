import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../src/config/env.js';

describe('loadConfig', () => {
  it('applies defaults when variables are unset or empty', () => {
    const config = loadConfig({ API_PORT: '', WEB_ORIGIN: '' });
    expect(config).toEqual({
      nodeEnv: 'development',
      isProduction: false,
      host: '0.0.0.0',
      port: 4000,
      logLevel: 'info',
      corsOrigins: [],
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('reads valid values and a comma-separated origin allowlist', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      API_HOST: '127.0.0.1',
      API_PORT: '8080',
      LOG_LEVEL: 'warn',
      WEB_ORIGIN: 'http://localhost:3000, https://app.example.com',
    });
    expect(config).toMatchObject({
      nodeEnv: 'production',
      isProduction: true,
      host: '127.0.0.1',
      port: 8080,
      logLevel: 'warn',
      corsOrigins: ['http://localhost:3000', 'https://app.example.com'],
    });
  });

  it('ignores variables the API does not own', () => {
    expect(() => loadConfig({ DATABASE_URL: 'x', SOMETHING_ELSE: 'y' })).not.toThrow();
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['API_PORT', 'not-a-port'],
    ['API_PORT', '70000'],
    ['API_PORT', '4000.5'],
    ['LOG_LEVEL', 'verbose'],
    ['WEB_ORIGIN', 'http://localhost:3000/'],
    ['WEB_ORIGIN', 'https://app.example.com/path'],
    ['WEB_ORIGIN', 'ftp://files.example.com'],
    ['WEB_ORIGIN', '*'],
  ])('fails fast on invalid %s=%s, naming the variable but not the value', (key, value) => {
    let error;
    try {
      loadConfig({ [key]: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain(key);
    expect(error.message).not.toContain(value);
  });
});
