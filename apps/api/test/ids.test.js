import { describe, expect, it } from 'vitest';

import { createTestApp } from './helpers.js';
import { ApiError } from '../src/common/errors/api-error.js';
import { isUuid, requireReferenceId, requireResourceId } from '../src/common/ids.js';

const VALID = ['00000000-0000-4000-8000-000000000001', 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'];
const MALFORMED = [
  '',
  'abc',
  'prj_01J0000000000000000000000',
  '00000000-0000-4000-8000-00000000000',
  '00000000-0000-4000-8000-0000000000012',
  '00000000000040008000000000000001',
  '{00000000-0000-4000-8000-000000000001}',
  ' 00000000-0000-4000-8000-000000000001',
  'g0000000-0000-4000-8000-000000000001',
  "00000000-0000-4000-8000-000000000001' OR 1=1",
  undefined,
  null,
  42,
];

describe('isUuid', () => {
  it.each(VALID)('accepts %s', (value) => expect(isUuid(value)).toBe(true));
  it.each(MALFORMED)('rejects %s', (value) => expect(isUuid(value)).toBe(false));
});

describe('requireResourceId', () => {
  it('returns a well-formed ID unchanged', () => {
    expect(requireResourceId(VALID[0])).toBe(VALID[0]);
  });

  it.each(MALFORMED)('treats %s as an unknown resource: 404 RESOURCE_NOT_FOUND', (value) => {
    let error;
    try {
      requireResourceId(value);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('RESOURCE_NOT_FOUND');
    expect(error.statusCode).toBe(404);
  });
});

describe('requireReferenceId', () => {
  const notFound = () => new ApiError('PROJECT_NOT_FOUND', 'Project not found.');

  it('returns a well-formed ID unchanged', () => {
    expect(requireReferenceId(VALID[1], notFound)).toBe(VALID[1]);
  });

  it.each(MALFORMED)('throws the caller’s unknown-reference error for %s', (value) => {
    expect(() => requireReferenceId(value, notFound)).toThrow(
      expect.objectContaining({ code: 'PROJECT_NOT_FOUND', statusCode: 404 }),
    );
  });

  it('supports 422 INVALID_REFERENCE fields', () => {
    const invalid = () => new ApiError('INVALID_REFERENCE', 'Unknown provider.');
    expect(() => requireReferenceId('nope', invalid)).toThrow(
      expect.objectContaining({ code: 'INVALID_REFERENCE', statusCode: 422 }),
    );
  });
});

describe('malformed path IDs over HTTP', () => {
  it('get the same 404 envelope as an unknown ID, never 400 or 500', async () => {
    const app = await createTestApp({
      extend: (instance, _options, done) => {
        instance.get('/test/things/:id', (request) => {
          requireResourceId(request.params.id);
          return { data: {} };
        });
        done();
      },
    });
    try {
      for (const id of ['abc', '1%27%20OR%201%3D1', '00000000-0000-4000-8000-00000000000z']) {
        const response = await app.inject({ method: 'GET', url: `/test/things/${id}` });
        expect(response.statusCode).toBe(404);
        expect(response.json().error).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      }
    } finally {
      await app.close();
    }
  });
});
