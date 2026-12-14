import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  changedPaths,
  decide,
  findPullNumber,
  main,
  MARKER,
  notVerifiedText,
  parseDependabotUpdateType,
  aiGatedFiles,
  riskyFiles,
} from '../scripts/github/auto-merge-policy.js';

const basePr = {
  owner: 'PatyaiKasha',
  author: 'PatyaiKasha',
  draft: false,
  labels: ['slice:S1', 'area:api'],
  body: 'Closes #12\n\n**Not verified:** nothing\n',
  files: ['apps/api/src/routes/projects.js', 'apps/api/package.json'],
  dependabotUpdateType: '',
};

const tierSample = [
  'apps/api/src/index.js',
  'apps/api/package.json',
  'packages/database/prisma/migrations/20261214_init/migration.sql',
  '.github/workflows/ci.yml',
  '.claude/hooks/guard-bash.js',
  'scripts/github/lib.js',
  'docs/adr/0001-record.md',
  'DECISIONS_AND_OPEN_QUESTIONS.md',
  'CLAUDE.md',
  'docs/04-API_CONTRACTS.md',
  'ROADMAP.md',
  'package.json',
  'pnpm-workspace.yaml',
];

describe('riskyFiles (owner-only paths)', () => {
  it('flags the review gate and decision records, not routine slice paths', () => {
    expect(riskyFiles(tierSample)).toEqual([
      '.github/workflows/ci.yml',
      '.claude/hooks/guard-bash.js',
      'scripts/github/lib.js',
      'docs/adr/0001-record.md',
      'DECISIONS_AND_OPEN_QUESTIONS.md',
      'CLAUDE.md',
    ]);
  });
});

describe('aiGatedFiles', () => {
  it('flags migrations, root manifests, the contract and the roadmap, ignoring non-root files', () => {
    expect(aiGatedFiles(tierSample)).toEqual([
      'packages/database/prisma/migrations/20261214_init/migration.sql',
      'docs/04-API_CONTRACTS.md',
      'ROADMAP.md',
      'package.json',
      'pnpm-workspace.yaml',
    ]);
  });

  it('never overlaps the owner-only paths', () => {
    expect(riskyFiles(aiGatedFiles(tierSample))).toEqual([]);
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

  it('requires owner review for owner-only paths (workflows, scripts/github, ADRs)', () => {
    const res = decide({
      ...basePr,
      files: ['.github/workflows/ci.yml', 'scripts/github/lib.js', 'docs/adr/0002-x.md'],
    });
    expect(res).toEqual({
      action: 'owner',
      reasons: ['touches owner-only path(s): .github/workflows/ci.yml, scripts/github/lib.js, docs/adr/0002-x.md'],
    });
  });

  it('lets the AI review gate migrations, manifests and the contract', () => {
    const files = [
      'packages/database/prisma/migrations/001_init/migration.sql',
      'package.json',
      'docs/04-API_CONTRACTS.md',
      'apps/api/src/index.js',
    ];
    expect(decide({ ...basePr, files })).toEqual({
      action: 'auto',
      reasons: [
        'PR by owner with everything verified; AI review gates the merge of: ' +
          'packages/database/prisma/migrations/001_init/migration.sql, package.json, docs/04-API_CONTRACTS.md',
      ],
    });
  });

  it('still requires the owner when an AI-gated PR also touches an owner-only path', () => {
    const res = decide({ ...basePr, files: ['package.json', 'CLAUDE.md'] });
    expect(res).toEqual({ action: 'owner', reasons: ['touches owner-only path(s): CLAUDE.md'] });
  });

  it('still requires the owner for an AI-gated PR with something not verified or on hold', () => {
    const files = ['packages/database/prisma/migrations/001_init/migration.sql'];
    expect(decide({ ...basePr, files, body: '**Not verified:** seed on staging' }).action).toBe('owner');
    expect(decide({ ...basePr, files, labels: ['hold'] }).action).toBe('owner');
    expect(decide({ ...basePr, files, author: 'someone-else' }).action).toBe('owner');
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
      'touches owner-only path(s): .github/workflows/ci.yml',
      'PR body has no Not verified line',
    ]);
  });
});

describe('parseDependabotUpdateType', () => {
  const message = (type) =>
    `Bump zod from 4.6.7 to 4.7.0\n\n---\nupdated-dependencies:\n- dependency-name: zod\n  dependency-version: 4.7.0\n  dependency-type: direct:production\n  update-type: ${type}\n...\n`;

  it('reads the update type from Dependabot commit metadata', () => {
    expect(parseDependabotUpdateType([message('version-update:semver-minor')])).toBe('version-update:semver-minor');
  });

  it('takes the riskiest entry of a grouped update', () => {
    const grouped = `${message('version-update:semver-patch')}  update-type: version-update:semver-major\n`;
    expect(parseDependabotUpdateType([grouped])).toBe('version-update:semver-major');
    expect(
      parseDependabotUpdateType([message('version-update:semver-patch'), message('version-update:semver-minor')]),
    ).toBe('version-update:semver-minor');
    expect(
      parseDependabotUpdateType([message('version-update:semver-major'), message('version-update:semver-patch')]),
    ).toBe('version-update:semver-major');
  });

  it('returns an empty string for missing or unknown types', () => {
    expect(parseDependabotUpdateType(['Bump zod'])).toBe('');
    expect(parseDependabotUpdateType([message('security-update:something-new')])).toBe('');
  });
});

describe('findPullNumber', () => {
  it('uses the pull_requests listed in the event, preferring a PR into main', () => {
    const run = vi.fn();
    expect(
      findPullNumber(
        { pull_requests: [{ number: 3, base: { ref: 'release' } }, { number: 5, base: { ref: 'main' } }] },
        'o/r',
        run,
      ),
    ).toBe(5);
    expect(run).not.toHaveBeenCalled();
  });

  it('looks up a fork PR by head owner, branch and commit', () => {
    const run = vi.fn(() => [
      { number: 8, head: { sha: 'old' } },
      { number: 9, head: { sha: 'abc' } },
    ]);
    const workflowRun = {
      pull_requests: [],
      head_branch: 'fix-typo',
      head_sha: 'abc',
      head_repository: { owner: { login: 'someone' } },
    };
    expect(findPullNumber(workflowRun, 'o/r', run)).toBe(9);
    expect(run).toHaveBeenCalledWith(['api', 'repos/o/r/pulls?state=open&head=someone:fix-typo&per_page=100'], {
      json: true,
    });
    expect(findPullNumber({ ...workflowRun, head_sha: 'zzz' }, 'o/r', run)).toBeNull();
    expect(findPullNumber({ pull_requests: [] }, 'o/r', run)).toBeNull();
  });
});

describe('main', () => {
  let dir;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  const repo = 'PatyaiKasha/devpilot';
  const basePull = {
    number: 7,
    state: 'open',
    draft: false,
    head: { sha: 'abc123' },
    user: { login: 'PatyaiKasha' },
    labels: [{ name: 'needs-owner' }],
    body: '**Not verified:** nothing',
  };
  const workflowRun = { event: 'pull_request', head_branch: 'feat/7-x', head_sha: 'abc123', pull_requests: [{ number: 7 }] };

  function setup({ pull = basePull, files = [], commits = [], event = { workflow_run: workflowRun } } = {}) {
    dir = mkdtempSync(join(tmpdir(), 'auto-merge-policy-'));
    const eventPath = join(dir, 'event.json');
    writeFileSync(eventPath, JSON.stringify(event));
    const calls = [];
    const run = vi.fn((args, options) => {
      calls.push({ args, options });
      if (args[0] !== 'api') return '';
      if (args[1].endsWith('/files?per_page=100')) return [files];
      if (args[1].endsWith('/commits?per_page=100')) return commits;
      if (args[1] === `repos/${repo}/pulls/7`) return pull;
      throw new Error(`unexpected gh call: ${args.join(' ')}`);
    });
    const comment = vi.fn();
    const env = {
      GITHUB_EVENT_PATH: eventPath,
      REPO: repo,
      OWNER: 'PatyaiKasha',
      MERGE_TOKEN: 'merge-token',
      GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
    };
    return { calls, run, comment, env, deps: { env, run, comment } };
  }

  it('enables auto-merge with the merge token and drops needs-owner for a low-risk PR', () => {
    const t = setup({ files: [{ filename: 'apps/api/src/index.js' }] });
    const decision = main(t.deps);

    expect(decision.action).toBe('auto');
    expect(t.calls.map((c) => c.args[1])).toEqual([
      `repos/${repo}/pulls/7`,
      `repos/${repo}/pulls/7/files?per_page=100`,
      'merge',
      'edit',
    ]);
    expect(t.calls[2]).toEqual({
      args: ['pr', 'merge', '7', '-R', repo, '--auto', '--merge'],
      options: { env: { GH_TOKEN: 'merge-token' } },
    });
    expect(t.calls[3].args).toEqual(['pr', 'edit', '7', '-R', repo, '--remove-label', 'needs-owner']);
    expect(t.comment).toHaveBeenCalledWith(repo, 7, MARKER, expect.stringContaining('Auto-merge enabled'));
    expect(readFileSync(t.env.GITHUB_STEP_SUMMARY, 'utf8')).toContain('Auto-merge enabled');
  });

  it('sends a PR that renames a file out of a risky path to the owner', () => {
    const t = setup({
      pull: { ...basePull, labels: [] },
      files: [{ filename: 'notes/record.md', previous_filename: 'docs/adr/0001-record.md' }],
    });
    const decision = main(t.deps);

    expect(decision).toEqual({ action: 'owner', reasons: ['touches owner-only path(s): docs/adr/0001-record.md'] });
    expect(t.calls[2].args).toContain('--disable-auto');
    expect(t.calls[3].args).toEqual(['pr', 'edit', '7', '-R', repo, '--add-label', 'needs-owner']);
    expect(t.comment).toHaveBeenCalledWith(repo, 7, MARKER, expect.stringContaining('needs-owner'));
  });

  it('reads the Dependabot update type from the PR commits', () => {
    const t = setup({
      pull: { ...basePull, user: { login: 'dependabot[bot]' }, labels: [] },
      files: [{ filename: 'package.json' }],
      commits: [{ commit: { message: 'Bump zod\n\n---\nupdated-dependencies:\n  update-type: version-update:semver-minor\n' } }],
    });
    expect(main(t.deps)).toEqual({ action: 'auto', reasons: ['Dependabot version-update:semver-minor'] });
    expect(t.calls.map((c) => c.args[1])).toContain(`repos/${repo}/pulls/7/commits?per_page=100`);
  });

  it('does nothing when the PR is closed or its head moved on', () => {
    for (const pull of [
      { ...basePull, state: 'closed' },
      { ...basePull, head: { sha: 'newer' } },
    ]) {
      const t = setup({ pull });
      expect(main(t.deps).action).toBe('none');
      expect(t.calls).toHaveLength(1);
      expect(t.comment).not.toHaveBeenCalled();
      expect(readFileSync(t.env.GITHUB_STEP_SUMMARY, 'utf8')).toContain('nothing to do');
    }
  });

  it('does nothing when no open PR matches the run', () => {
    const t = setup({ event: { workflow_run: { ...workflowRun, pull_requests: [], head_repository: undefined } } });
    expect(main(t.deps)).toEqual({ action: 'none', reasons: ['no open PR for feat/7-x at abc123'] });
    expect(t.calls).toHaveLength(0);
  });

  it('only disables auto-merge for a draft PR and tolerates gh failing on it', () => {
    const t = setup({ pull: { ...basePull, draft: true, labels: [] } });
    const fallback = t.run.getMockImplementation();
    t.run.mockImplementation((args, options) => {
      if (args[0] === 'pr') {
        t.calls.push({ args });
        throw new Error('auto-merge is not enabled');
      }
      return fallback(args, options);
    });
    expect(main(t.deps).action).toBe('skip');
    expect(t.calls.at(-1).args).toContain('--disable-auto');
  });

  it('requires the event path, repository, owner and a workflow_run event', () => {
    expect(() => main({ env: {}, run: vi.fn(), comment: vi.fn() })).toThrow(
      'GITHUB_EVENT_PATH, REPO and OWNER are required',
    );
    const t = setup({ event: { pull_request: { number: 7 } } });
    expect(() => main(t.deps)).toThrow('expected a workflow_run event');
  });
});
