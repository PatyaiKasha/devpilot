import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { repoRoot, runHook } from './run-hook.js';

// Files must live inside the repository for the hook (and the root ESLint
// config) to pick them up; each test gets its own folder, removed afterwards.
// Folder names are kebab-case too: unicorn/filename-case also checks directories.
const base = path.join(repoRoot, 'test/hooks/tmp');
let dir;
let count = 0;

beforeEach(() => {
  count += 1;
  dir = path.join(base, `case-${process.pid}-${count}`);
  mkdirSync(dir, { recursive: true });
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function lint(file) {
  return runHook('lint-edited.js', { tool_input: { file_path: file } }, { CLAUDE_PROJECT_DIR: repoRoot });
}

function write(name, content) {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  return file;
}

describe('lint-edited', () => {
  it('reports errors that --fix cannot fix', () => {
    const { code, stderr } = lint(write('bad.js', 'const unused = 1;\n'));
    expect(code).toBe(2);
    expect(stderr).toMatch(/no-unused-vars/);
  });

  it('fixes what it can and passes', () => {
    const file = write('fixable.js', 'export function f(a) {\n  if (!!a) return 1;\n  return 0;\n}\n');
    expect(lint(file).code).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('if (a)');
  });

  it('passes a clean file', () => {
    const { code, stderr } = lint(write('clean.js', 'export const x = 1;\n'));
    expect(stderr).toBe('');
    expect(code).toBe(0);
  });

  it('enforces the kebab-case file name rule', () => {
    const { code, stderr } = lint(write('BadName.js', 'export const x = 1;\n'));
    expect(code).toBe(2);
    expect(stderr).toMatch(/filename-case/);
  });

  it('skips files that are not JavaScript', () => {
    expect(lint(write('notes.md', 'const unused = 1;\n')).code).toBe(0);
  });

  it('skips files outside the repository', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'lint-edited-'));
    try {
      const file = path.join(outside, 'bad.js');
      writeFileSync(file, 'const unused = 1;\n');
      expect(lint(file).code).toBe(0);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('skips a file that no longer exists and empty input', () => {
    expect(lint(path.join(dir, 'gone.js')).code).toBe(0);
    expect(runHook('lint-edited.js', {}).code).toBe(0);
  });
});
