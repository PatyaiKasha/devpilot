import { describe, expect, it } from 'vitest';
import { branchName, issueFromBranch, parseTestCounts, sliceOf } from '../scripts/github/lib.js';

describe('branchName', () => {
  it.each([
    [10, 'S0: API skeleton (Fastify, config, request IDs, error handler, health)', 'feat/10-api-skeleton'],
    [8, 'feat(contracts): core schemas, enums & error codes', 'feat/8-core-schemas-enums-error-codes'],
    [74, 'chore(repo): Dependabot, CodeQL, PR template, hook tests', 'chore/74-dependabot-codeql-pr-template-hook'],
    [7, 'ci: GitHub Actions pipeline', 'ci/7-github-actions-pipeline'],
    [52, 'S7: Search — global search UI', 'feat/52-search-global-search-ui'],
    [3, 'Décision: ???', 'feat/3-decision'],
    [4, '(epic)', 'feat/4'],
  ])('#%i %j -> %s', (number, title, expected) => {
    expect(branchName(number, title)).toBe(expected);
  });
});

describe('sliceOf / issueFromBranch', () => {
  it('reads the slice label in both gh shapes', () => {
    expect(sliceOf([{ name: 'area:api' }, { name: 'slice:S3' }])).toBe('S3');
    expect(sliceOf(['slice:S0'])).toBe('S0');
    expect(sliceOf([{ name: 'area:repo' }])).toBeNull();
  });

  it('reads the issue number from a branch name', () => {
    expect(issueFromBranch('feat/10-api-skeleton')).toBe(10);
    expect(issueFromBranch('main')).toBeNull();
  });
});

describe('parseTestCounts', () => {
  const ts = 'Unit, contract and API tests\tRun pnpm test\t2026-12-13T21:12:59.0705799Z ';
  const log = [
    `${ts}packages/contracts test:  Test Files  3 passed (3)`,
    `${ts}packages/contracts test:       Tests  62 passed (62)`,
    `${ts}packages/database test:  Test Files  1 failed | 3 passed (4)`,
    `${ts}packages/database test:       Tests  2 failed | 18 passed (20)`,
    `${ts}^[[2m Test Files ^[[22m ^[[1m^[[32m2 passed^[[39m^[[22m^[[90m (2)^[[39m`,
    `${ts}\u001B[2m      Tests \u001B[22m \u001B[1m\u001B[32m36 passed\u001B[39m\u001B[22m\u001B[90m (36)\u001B[39m`,
  ].join('\n');

  it('extracts every suite, with literal and raw colour codes', () => {
    expect(parseTestCounts(log)).toEqual([
      { suite: 'packages/contracts', files: 3, tests: 62, passed: 62, failed: 0 },
      { suite: 'packages/database', files: 4, tests: 20, passed: 18, failed: 2 },
      { suite: 'repository (test:repo)', files: 2, tests: 36, passed: 36, failed: 0 },
    ]);
  });

  it('returns nothing for a log without Vitest summaries', () => {
    expect(parseTestCounts('Run pnpm lint\n✓ done')).toEqual([]);
  });
});
