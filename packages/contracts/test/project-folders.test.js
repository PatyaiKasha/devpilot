import { describe, expect, it } from 'vitest';

import { listProjectFoldersQuerySchema, PROJECT_FOLDERS_MAX, projectFolderListingResponseSchema } from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const folder = { name: 'app', path: '/work/app', isGitWorkingTree: true };
const listing = { path: '/work', parentPath: null, isGitWorkingTree: false, folders: [folder], truncated: false };
const roots = { ...listing, path: null };

describe('project folders (contract §7.9, §8.1)', () => {
  it('accepts an absolute path or none', () => {
    expect(listProjectFoldersQuerySchema.parse({})).toEqual({});
    expect(listProjectFoldersQuerySchema.parse({ path: '/work/my app' })).toEqual({ path: '/work/my app' });
  });

  it.each([
    ['an empty path', { path: '' }],
    ['a relative path', { path: 'work' }],
    ['".."', { path: '/work/../etc' }],
    ['a NUL character', { path: '/work\0' }],
    ['a repeated path', { path: ['/a', '/b'] }],
    ['a path that is too long', { path: `/${'x'.repeat(1024)}` }],
    ['an unknown parameter', { hidden: 'true' }],
  ])('rejects %s', (_case, query) => {
    expect(ok(listProjectFoldersQuerySchema, query)).toBe(false);
  });

  it('accepts a folder and the list of allowed folders', () => {
    expect(ok(projectFolderListingResponseSchema, { data: listing })).toBe(true);
    expect(ok(projectFolderListingResponseSchema, { data: roots })).toBe(true);
  });

  it.each([
    ['allowed folders with a parent', { ...roots, parentPath: '/' }],
    ['allowed folders that are a Git working tree', { ...roots, isGitWorkingTree: true }],
    ['a relative path', { ...listing, folders: [{ ...folder, path: 'app' }] }],
    ['an unknown field', { ...listing, files: [] }],
    ['too many folders', { ...listing, folders: Array.from({ length: PROJECT_FOLDERS_MAX + 1 }, () => folder) }],
  ])('rejects %s', (_case, data) => {
    expect(ok(projectFolderListingResponseSchema, { data })).toBe(false);
  });
});
