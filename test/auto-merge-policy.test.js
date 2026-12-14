import { describe, expect, it } from 'vitest';
import { decide, notVerifiedText, riskyFiles } from '../scripts/github/auto-merge-policy.js';

const basePr = {
  owner: 'PatyaiKasha',
  author: 'PatyaiKasha',
  draft: false,
  labels: ['slice:S1', 'area:api'],
  body: 'Closes #12\n\n**Not verified:** nothing\n',
  files: ['apps/api/src/routes/projects.js', 'apps/api/package.json'],
  dependabotUpdateType: '',
};

describe('riskyFiles', () => {
  it('flags risky prefixes and exact root files while ignoring non-root files', () => {
    expect(
      riskyFiles([
        'apps/api/src/index.js',
        'apps/api/package.json',
        'packages/database/prisma/migrations/20261214_init/migration.sql',
        '.github/workflows/ci.yml',
        '.claude/hooks/guard-bash.js',
        'scripts/github/lib.js',
        'docs/adr/0001-record.md',
        'docs/04-API_CONTRACTS.md',
        'package.json',
        'pnpm-workspace.yaml',
      ]),
    ).toEqual([
      'packages/database/prisma/migrations/20261214_init/migration.sql',
      '.github/workflows/ci.yml',
      '.claude/hooks/guard-bash.js',
      'scripts/github/lib.js',
      'docs/adr/0001-record.md',
      'docs/04-API_CONTRACTS.md',
      'package.json',
      'pnpm-workspace.yaml',
    ]);
  });
});

describe('notVerifiedText', () => {
  it('returns null when the line is missing', () => {
    expect(notVerifiedText('## Summary\n\nNo verification block')).toBeNull();
    expect(notVerifiedText('')).toBeNull();
  });

  it('strips HTML comments and trims the remainder', () => {
    expect(notVerifiedText('**Not verified:** <!-- comment --> nothing ')).toBe('nothing');
    expect(notVerifiedText('**Not verified:** <!-- what was not checked -->')).toBe('');
    expect(notVerifiedText('**Not verified:** <!<!-- inner -->-- --> nothing')).toBe('nothing');
  });
});

describe('decide', () => {
  it('skips draft PRs', () => {
    expect(decide({ ...basePr, draft: true })).toEqual({
      action: 'skip',
      reasons: ['PR is a draft'],
    });
  });

  it('allows auto-merge for Dependabot patch and minor updates regardless of package.json', () => {
    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        files: ['package.json', 'pnpm-lock.yaml'],
        dependabotUpdateType: 'version-update:semver-minor',
      }),
    ).toEqual({
      action: 'auto',
      reasons: ['Dependabot version-update:semver-minor'],
    });

    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        files: ['package.json'],
        dependabotUpdateType: 'version-update:semver-patch',
      }),
    ).toEqual({
      action: 'auto',
      reasons: ['Dependabot version-update:semver-patch'],
    });
  });

  it('requires owner review for major, unknown, or held Dependabot updates', () => {
    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        dependabotUpdateType: 'version-update:semver-major',
      }),
    ).toEqual({
      action: 'owner',
      reasons: ['major or unknown Dependabot update'],
    });

    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        dependabotUpdateType: '',
      }),
    ).toEqual({
      action: 'owner',
      reasons: ['major or unknown Dependabot update'],
    });

    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        labels: ['hold'],
        dependabotUpdateType: 'version-update:semver-minor',
      }),
    ).toEqual({
      action: 'owner',
      reasons: ['PR has label hold'],
    });
  });

  it('allows auto-merge for clean owner PRs with Not verified: nothing', () => {
    expect(decide(basePr)).toEqual({
      action: 'auto',
      reasons: ['low-risk PR by owner with everything verified'],
    });

    expect(decide({ ...basePr, body: '**Not verified:** N/A.' })).toMatchObject({ action: 'auto' });
  });

  it('requires owner review for non-owner author', () => {
    expect(decide({ ...basePr, author: 'contributor' })).toEqual({
      action: 'owner',
      reasons: ['author is not the repository owner'],
    });
  });

  it('requires owner review for hold or type:decision labels', () => {
    expect(decide({ ...basePr, labels: ['hold'] })).toEqual({
      action: 'owner',
      reasons: ['PR has label hold'],
    });
    expect(decide({ ...basePr, labels: ['type:decision'] })).toEqual({
      action: 'owner',
      reasons: ['PR has label type:decision'],
    });
  });

  it('requires owner review for risky paths (migrations, workflows, scripts/github)', () => {
    const res = decide({
      ...basePr,
      files: [
        'packages/database/prisma/migrations/001_init/migration.sql',
        '.github/workflows/ci.yml',
        'scripts/github/lib.js',
      ],
    });
    expect(res.action).toBe('owner');
    expect(res.reasons[0]).toContain('packages/database/prisma/migrations/001_init/migration.sql');
    expect(res.reasons[0]).toContain('.github/workflows/ci.yml');
    expect(res.reasons[0]).toContain('scripts/github/lib.js');
  });

  it('requires owner review when Not verified is missing, comment-only, or non-empty', () => {
    expect(decide({ ...basePr, body: 'Closes #12' })).toEqual({
      action: 'owner',
      reasons: ['PR body has no Not verified line'],
    });

    expect(decide({ ...basePr, body: '**Not verified:** <!-- placeholder only -->' })).toEqual({
      action: 'owner',
      reasons: ['Not verified is empty'],
    });

    expect(decide({ ...basePr, body: '**Not verified:** database tests skipped' })).toEqual({
      action: 'owner',
      reasons: ['Not verified: "database tests skipped"'],
    });
  });

  it('collects all failing reasons at once', () => {
    const res = decide({
      ...basePr,
      author: 'other',
      labels: ['hold', 'type:decision'],
      files: ['.github/workflows/ci.yml'],
      body: 'No section here',
    });
    expect(res.action).toBe('owner');
    expect(res.reasons).toEqual([
      'author is not the repository owner',
      'PR has label hold',
      'PR has label type:decision',
      'touches risky path(s): .github/workflows/ci.yml',
      'PR body has no Not verified line',
    ]);
  });
});
