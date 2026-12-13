import { describe, expect, it } from 'vitest';
import { assertTestDatabaseUrl, getTestDatabaseUrl } from '../src/testing.js';

describe('assertTestDatabaseUrl', () => {
  it('accepts a database whose name ends in _test', () => {
    expect(assertTestDatabaseUrl('postgresql://u:p@localhost:5432/devpilot_test')).toBe('devpilot_test');
  });

  it.each([
    'postgresql://u:p@localhost:5432/devpilot',
    'postgresql://u:p@localhost:5432/devpilot_test_copy',
    'postgresql://u:p@localhost:5432/',
    'postgresql://u:p@localhost:5432/test',
  ])('refuses %s', (url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrow(/must end in "_test"/);
  });

  it.each([undefined, '', 'not a url'])('refuses a missing or invalid URL (%s)', (url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrow(/missing or not a valid URL/);
  });
});

describe('getTestDatabaseUrl', () => {
  it('prefers TEST_DATABASE_URL over DATABASE_URL', () => {
    expect(getTestDatabaseUrl({ TEST_DATABASE_URL: 'a', DATABASE_URL: 'b' })).toBe('a');
    expect(getTestDatabaseUrl({ TEST_DATABASE_URL: '', DATABASE_URL: 'b' })).toBe('b');
    expect(getTestDatabaseUrl({})).toBeUndefined();
  });
});
