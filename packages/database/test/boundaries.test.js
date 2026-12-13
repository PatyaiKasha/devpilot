// "No Prisma types leak into contracts": @devpilot/contracts must not depend
// on Prisma or on this package.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const contractsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../contracts');

describe('package boundaries', () => {
  it('@devpilot/contracts has no Prisma or database dependency', () => {
    const pkg = JSON.parse(readFileSync(path.join(contractsDir, 'package.json'), 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
    expect(deps.filter((d) => /prisma|@devpilot\/database|^pg$/.test(d))).toEqual([]);
  });

  it('@devpilot/contracts source never imports Prisma or this package', () => {
    const files = readdirSync(path.join(contractsDir, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(path.join(contractsDir, 'src', file), 'utf8');
      expect(source, file).not.toMatch(/from\s+['"](@prisma\/|prisma|@devpilot\/database|pg['"])/);
    }
  });
});
