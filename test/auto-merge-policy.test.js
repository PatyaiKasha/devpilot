import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changedPaths, decide, main, MARKER, notVerifiedText, riskyFiles } from '../scripts/github/auto-merge-policy.js';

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

describe('changedPaths', () => {
  it('counts a renamed file under its new and previous name', () => {
    expect(
      changedPaths([
        { filename: 'apps/api/src/index.js', status: 'modified' },
        { filename: 'docs/old-adr.md', previous_filename: 'docs/adr/0001-record.md', status: 'renamed' },
      ]),
    ).toEqual(['apps/api/src/index.js', 'docs/old-adr.md', 'docs/adr/0001-record.md']);
  });

  it('flags a move out of a risky path', () => {
    const files = changedPaths([{ filename: 'notes/record.md', previous_filename: 'docs/adr/0001-record.md' }]);
    expect(riskyFiles(files)).toEqual(['docs/adr/0001-record.md']);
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

  it('reads the whole section, not only the first line', () => {
    expect(notVerifiedText('**Not verified:** nothing\n- database tests skipped\n')).toBe(
      'nothing\n- database tests skipped',
    );
    expect(notVerifiedText('**Not verified:**\n\n- E2E not run\r\n')).toBe('- E2E not run');
  });

  it('stops at the next heading or --- line', () => {
    expect(notVerifiedText('**Not verified:** nothing\n\n## Notes\n\nfree text')).toBe('nothing');
    expect(notVerifiedText('**Not verified:** nothing\n**E2E:** not run')).toBe('nothing\n**E2E:** not run');
    expect(notVerifiedText('**Not verified:** nothing\n#123 not run')).toBe('nothing\n#123 not run');
    expect(notVerifiedText('**Not verified:** nothing\n\n---\n\n🤖 Generated with [Claude Code]')).toBe('nothing');
    expect(notVerifiedText('**Not verified:** nothing\n\n<!-- multi\nline comment -->\n')).toBe('nothing');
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

  it('requires owner review for Dependabot updates that touch .github/', () => {
    expect(
      decide({
        ...basePr,
        author: 'dependabot[bot]',
        files: ['.github/workflows/ci.yml', '.github/workflows/codeql.yml'],
        dependabotUpdateType: 'version-update:semver-minor',
      }),
    ).toEqual({
      action: 'owner',
      reasons: ['Dependabot update touches .github/workflows/ci.yml, .github/workflows/codeql.yml'],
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

    expect(decide({ ...basePr, body: '**Not verified:** nothing\n- E2E not run' })).toEqual({
      action: 'owner',
      reasons: ['Not verified: "nothing - E2E not run"'],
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

describe('main', () => {
  let dir;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function setup({ pr, files }) {
    dir = mkdtempSync(join(tmpdir(), 'auto-merge-policy-'));
    const eventPath = join(dir, 'event.json');
    writeFileSync(eventPath, JSON.stringify({ pull_request: pr }));
    const calls = [];
    const run = vi.fn((args, options) => {
      calls.push({ args, options });
      if (args[0] === 'api') return [files];
      return '';
    });
    const comment = vi.fn();
    const env = {
      GITHUB_EVENT_PATH: eventPath,
      REPO: 'PatyaiKasha/devpilot',
      OWNER: 'PatyaiKasha',
      MERGE_TOKEN: 'merge-token',
      GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
    };
    return { calls, run, comment, env };
  }

  const pr = {
    number: 7,
    draft: false,
    user: { login: 'PatyaiKasha' },
    labels: [{ name: 'needs-owner' }],
    body: '**Not verified:** nothing',
  };

  it('enables auto-merge with the merge token and drops needs-owner for a low-risk PR', () => {
    const t = setup({ pr, files: [{ filename: 'apps/api/src/index.js' }] });
    const decision = main({ env: t.env, run: t.run, comment: t.comment });

    expect(decision.action).toBe('auto');
    expect(t.calls[0].args).toEqual([
      'api',
      'repos/PatyaiKasha/devpilot/pulls/7/files?per_page=100',
      '--paginate',
      '--slurp',
    ]);
    expect(t.calls[1]).toEqual({
      args: ['pr', 'merge', '7', '-R', 'PatyaiKasha/devpilot', '--auto', '--merge'],
      options: { env: { GH_TOKEN: 'merge-token' } },
    });
    expect(t.calls[2].args).toEqual(['pr', 'edit', '7', '-R', 'PatyaiKasha/devpilot', '--remove-label', 'needs-owner']);
    expect(t.comment).toHaveBeenCalledWith('PatyaiKasha/devpilot', 7, MARKER, expect.stringContaining('Auto-merge enabled'));
    expect(readFileSync(t.env.GITHUB_STEP_SUMMARY, 'utf8')).toContain('Auto-merge enabled');
  });

  it('sends a PR that renames a file out of a risky path to the owner', () => {
    const t = setup({
      pr: { ...pr, labels: [] },
      files: [{ filename: 'notes/record.md', previous_filename: 'docs/adr/0001-record.md' }],
    });
    const decision = main({ env: t.env, run: t.run, comment: t.comment });

    expect(decision).toEqual({ action: 'owner', reasons: ['touches risky path(s): docs/adr/0001-record.md'] });
    expect(t.calls.map((c) => c.args.slice(0, 2))).toEqual([
      ['api', 'repos/PatyaiKasha/devpilot/pulls/7/files?per_page=100'],
      ['pr', 'merge'],
      ['pr', 'edit'],
    ]);
    expect(t.calls[1].args).toContain('--disable-auto');
    expect(t.calls[2].args).toEqual(['pr', 'edit', '7', '-R', 'PatyaiKasha/devpilot', '--add-label', 'needs-owner']);
    expect(t.comment).toHaveBeenCalledWith('PatyaiKasha/devpilot', 7, MARKER, expect.stringContaining('needs-owner'));
  });

  it('only disables auto-merge for a draft PR and tolerates gh failing on it', () => {
    const t = setup({ pr: { ...pr, draft: true, labels: [] }, files: [] });
    t.run.mockImplementation((args) => {
      t.calls.push({ args });
      if (args[0] === 'api') return [[]];
      throw new Error('auto-merge is not enabled');
    });
    expect(main({ env: t.env, run: t.run, comment: t.comment }).action).toBe('skip');
    expect(t.calls.at(-1).args).toContain('--disable-auto');
  });

  it('requires the event path, repository and owner', () => {
    expect(() => main({ env: {}, run: vi.fn(), comment: vi.fn() })).toThrow('GITHUB_EVENT_PATH, REPO and OWNER are required');
  });
});
