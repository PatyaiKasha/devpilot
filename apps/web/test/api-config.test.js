import { describe, expect, it } from 'vitest';

import { DEFAULT_API_BASE_URL, ApiConfigError, getApiBaseUrl, resolveApiBaseUrl } from '../src/config/api-config.js';

describe('resolveApiBaseUrl', () => {
  it('falls back to the local API outside production', () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('   ', { nodeEnv: 'test' })).toBe(DEFAULT_API_BASE_URL);
    expect(DEFAULT_API_BASE_URL).toBe('http://localhost:4000/api/v1');
  });

  it('requires a value in production', () => {
    expect(() => resolveApiBaseUrl(undefined, { nodeEnv: 'production' })).toThrow(ApiConfigError);
    expect(() => resolveApiBaseUrl('', { nodeEnv: 'production' })).toThrow(/required in production/);
  });

  it('accepts http(s) URLs and drops trailing slashes', () => {
    expect(resolveApiBaseUrl('https://api.example.com/api/v1/')).toBe('https://api.example.com/api/v1');
    expect(resolveApiBaseUrl(' http://localhost:4000/api/v1 ')).toBe('http://localhost:4000/api/v1');
    expect(resolveApiBaseUrl('https://api.example.com', { nodeEnv: 'production' })).toBe(
      'https://api.example.com',
    );
  });

  it.each([
    ['not a url', /absolute URL/],
    ['/api/v1', /absolute URL/],
    ['ftp://api.example.com/api/v1', /http or https/],
    ['javascript:alert(1)', /http or https/],
    ['https://user:secret@api.example.com/api/v1', /credentials/],
    ['https://api.example.com/api/v1?x=1', /query or fragment/],
    ['https://api.example.com/api/v1#top', /query or fragment/],
    ['https://api.example.com/api/v1?', /query or fragment/],
  ])('rejects %s', (value, message) => {
    expect(() => resolveApiBaseUrl(value)).toThrow(message);
  });

  it('never puts the value in the error message', () => {
    const secret = 'https://user:s3cr3t-token@api.example.com';
    expect(() => resolveApiBaseUrl(secret)).toThrow(ApiConfigError);
    try {
      resolveApiBaseUrl(secret);
    } catch (error) {
      expect(error.message).not.toContain('s3cr3t-token');
      expect(error.message).toContain('NEXT_PUBLIC_API_BASE_URL');
    }
  });
});

describe('getApiBaseUrl', () => {
  it('reads NEXT_PUBLIC_API_BASE_URL when called', () => {
    const previous = process.env.NEXT_PUBLIC_API_BASE_URL;
    try {
      process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.com/api/v1/';
      expect(getApiBaseUrl()).toBe('https://api.example.com/api/v1');
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
      else process.env.NEXT_PUBLIC_API_BASE_URL = previous;
    }
  });
});
