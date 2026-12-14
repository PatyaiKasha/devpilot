import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ROOT_ENV_FILE, loadRootEnv } from '../src/config/load-root-env.js';

const KEYS = ['DEVPILOT_TEST_FROM_FILE', 'DEVPILOT_TEST_FROM_SHELL'];

describe('loadRootEnv', () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'devpilot-web-env-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const key of KEYS) delete process.env[key];
  });

  it('points at the repository root .env', () => {
    const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
    expect(fileURLToPath(ROOT_ENV_FILE)).toBe(path.join(repoRoot, '.env'));
  });

  it('loads variables from the file, and values already set win', () => {
    const file = path.join(dir, '.env');
    writeFileSync(file, 'DEVPILOT_TEST_FROM_FILE=file\nDEVPILOT_TEST_FROM_SHELL=file\n');
    process.env.DEVPILOT_TEST_FROM_SHELL = 'shell';

    expect(loadRootEnv(file)).toBe(true);
    expect(process.env.DEVPILOT_TEST_FROM_FILE).toBe('file');
    expect(process.env.DEVPILOT_TEST_FROM_SHELL).toBe('shell');
  });

  it('does nothing when the file is missing', () => {
    expect(loadRootEnv(path.join(dir, 'missing.env'))).toBe(false);
    expect(process.env.DEVPILOT_TEST_FROM_FILE).toBeUndefined();
  });
});
