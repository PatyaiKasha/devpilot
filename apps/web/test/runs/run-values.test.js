import { EXECUTION_COMMIT_FAILURE_CODES, EXECUTION_FAILURE_CODES, EXECUTION_STATUSES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../src/api/index.js';
import { diffBlocks } from '../../src/features/runs/diff-blocks.js';
import { runsLater } from '../../src/features/runs/files-that-run-later.js';
import {
  COMMIT_FAILURE_MESSAGES,
  defaultCommitMessage,
  FAILURE_MESSAGES,
  formatSeconds,
  newRunHref,
  RUN_STATUS_OPTIONS,
  runStatusDisplay,
  visibleText,
} from '../../src/features/runs/run-display.js';
import { parseAgentsParam } from '../../src/features/runs/run-agents.js';
import {
  emptyRunFormValues,
  hasRunChanges,
  refusedAgentIds,
  submitFieldErrors,
  validateRunForm,
} from '../../src/features/runs/run-form-values.js';
import { clearFilters, hasFilters, parseListParams, toRouterQuery } from '../../src/features/runs/run-list-query.js';

describe('runsLater', () => {
  it.each([
    ['package.json', 'build or package file'],
    ['apps/web/package.json', 'build or package file'],
    ['pnpm-lock.yaml', 'build or package file'],
    ['Makefile', 'build or package file'],
    ['makefile', 'build or package file'],
    ['Dockerfile.dev', 'build or package file'],
    ['compose.yaml', 'build or package file'],
    ['pyproject.toml', 'build or package file'],
    ['.github/workflows/ci.yml', 'CI workflow'],
    ['.github/actions/setup/action.yml', 'CI workflow'],
    ['.gitlab-ci.yml', 'CI workflow'],
    ['.husky/pre-commit', 'hook or editor settings'],
    ['.vscode/tasks.json', 'hook or editor settings'],
    ['.envrc', 'hook or editor settings'],
    ['scripts/release.js', 'script'],
    ['bin/run', 'script'],
    ['tools/deploy.sh', 'script'],
    ['vite.config.ts', 'configuration that is code'],
    ['.eslintrc.cjs', 'configuration that is code'],
    ['node_modules/left-pad/index.js', 'installed or built code'],
    ['apps/web/node_modules/a/package.json', 'installed or built code'],
    ['dist/main.js', 'installed or built code'],
  ])('marks %s: %s', (path, reason) => {
    expect(runsLater(path)).toBe(reason);
  });

  it.each(['README.md', 'src/index.js', 'docs/scripts.md', 'src/hooks/use-run.js', 'package.json.md', 'src/binary.js', 'my-package.json', 'docs/.github-workflows.md'])(
    'does not mark %s',
    (path) => {
      expect(runsLater(path)).toBeNull();
    },
  );
});

describe('diffBlocks', () => {
  const diff = [
    'diff --git a/a.sql b/a.sql',
    '--- a/a.sql',
    '+++ b/a.sql',
    '@@ -1,3 +1,3 @@',
    ' select 1;',
    '--- an SQL comment',
    '-old',
    '+++ added pluses',
    '\\ No newline at end of file',
    'diff --git a/b b/b',
    'new file mode 100644',
    '',
  ].join('\n');

  it('groups lines by kind; changed lines that look like a header stay changes', () => {
    expect(diffBlocks(diff).map(({ kind, text }) => [kind, text.split('\n').length])).toEqual([
      ['header', 3],
      ['hunk', 1],
      ['context', 1],
      ['removed', 2],
      ['added', 1],
      ['context', 1],
      ['header', 2],
    ]);
  });

  it('leaves nothing out', () => {
    expect(`${diffBlocks(diff).map((block) => block.text).join('\n')}\n`).toBe(diff);
  });
});

describe('visibleText', () => {
  it('spells out characters that would hide or reorder text', () => {
    expect(visibleText('a\u202Eb\u200Bc\rd\u001B[31m')).toBe('a⟨U+202E⟩b⟨U+200B⟩c⟨U+000D⟩d⟨U+001B⟩[31m');
  });

  it('keeps ordinary text, tabs and both kinds of line end', () => {
    expect(visibleText('Привіт\t👩‍💻\r\nnext\n')).toBe('Привіт\t👩‍💻\nnext\n');
  });
});

describe('run words', () => {
  it('has a label for every status and a message for every failure code', () => {
    expect(RUN_STATUS_OPTIONS.map(({ value }) => value)).toEqual([...EXECUTION_STATUSES]);
    expect(Object.keys(FAILURE_MESSAGES).toSorted()).toEqual([...EXECUTION_FAILURE_CODES].toSorted());
    expect(Object.keys(COMMIT_FAILURE_MESSAGES).toSorted()).toEqual([...EXECUTION_COMMIT_FAILURE_CODES].toSorted());
  });

  it('starts a commit message with one short line of the task or the request', () => {
    const prompt = `${'x'.repeat(80)}\nMore`;
    expect(defaultCommitMessage({ prompt }, { title: 'The task' })).toBe('The task');
    expect(defaultCommitMessage({ prompt }, undefined)).toBe(`${'x'.repeat(71)}…`);
    expect(defaultCommitMessage({ prompt: `${'x'.repeat(72)}\nMore` }, undefined)).toBe('x'.repeat(72));
  });

  it('shows a requested cancel until the run is final', () => {
    const cancelRequestedAt = '2026-12-23T10:00:00.000Z';
    expect(runStatusDisplay({ status: 'running', cancelRequestedAt }).label).toBe('Cancelling');
    expect(runStatusDisplay({ status: 'cancelled', cancelRequestedAt }).label).toBe('Cancelled');
    expect(runStatusDisplay({ status: 'completed', cancelRequestedAt }).label).toBe('Completed');
  });

  it('formats durations', () => {
    expect([5, 60, 125, 3600, 3780].map(formatSeconds)).toEqual(['5 s', '1 min', '2 min 5 s', '1 h', '1 h 3 min']);
  });

  it('links to the form with only the given fields', () => {
    expect(newRunHref({ projectId: null, taskId: 't1', agents: [] })).toEqual({ pathname: '/runs/new', query: { taskId: 't1' } });
  });
});

describe('the agents of a link', () => {
  const profiles = ['main', 'a', 'b:c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id }));
  const parse = (value) => parseAgentsParam(value, { profiles, agentProfileId: 'main' });

  it('come back as they were sent', () => {
    const agents = [{ agentProfileId: 'b:c', canEdit: true }, { agentProfileId: 'a', canEdit: false }];
    const { query } = newRunHref({ agents });
    expect(query).toEqual({ agents: 'b:c:edit,a:read' });
    expect(parse(query.agents)).toEqual({ agents, leftOut: false });
    expect(parse(undefined)).toEqual({ agents: [], leftOut: false });
  });

  it.each([
    ['an unknown profile', 'x:edit,a:read'],
    ['the agent of the run', 'main:edit,a:read'],
    ['a second time', 'a:read,a:edit'],
    ['an unknown right', 'd:write,a:read'],
    ['an inherited name as a right', 'd:toString,a:read'],
    ['no right', 'd,a:read'],
  ])('leave out %s, and say so', (_name, value) => {
    expect(parse(value)).toEqual({ agents: [{ agentProfileId: 'a', canEdit: false }], leftOut: true });
  });

  it('end at six, and a repeated parameter gives none', () => {
    const { agents, leftOut } = parse(['a', 'b:c', 'd', 'e', 'f', 'g', 'h'].map((id) => `${id}:read`).join(','));
    expect([agents.length, leftOut]).toEqual([6, true]);
    expect(parse(['a:read', 'd:read'])).toEqual({ agents: [], leftOut: true });
  });
});

describe('run form values', () => {
  const values = { ...emptyRunFormValues({ projectId: 'p', agentProfileId: 'a' }), prompt: ' Do it. ' };

  it('gives the contract payload, the time limit in seconds', () => {
    expect(validateRunForm({ ...values, timeoutMinutes: '20' })).toEqual({
      input: { projectId: 'p', agentProfileId: 'a', taskId: null, prompt: 'Do it.', agents: [], timeoutSeconds: 1200 },
    });
  });

  it('starts with a longer time limit when there are other agents', () => {
    const agents = [{ agentProfileId: 'b', canEdit: true }];
    const input = validateRunForm({ ...emptyRunFormValues({ projectId: 'p', agentProfileId: 'a', agents }), prompt: 'x' });
    expect(input.input).toMatchObject({ agents, timeoutSeconds: 1800 });
  });

  it('sees a change of the agents, but not of their order', () => {
    const [a, b] = ['a', 'b'].map((agentProfileId) => ({ agentProfileId, canEdit: false }));
    const initial = emptyRunFormValues({ agents: [a, b] });
    const changed = (agents) => hasRunChanges({ ...initial, agents }, initial);
    expect(changed([{ ...b }, { ...a }])).toBe(false);
    expect([changed([a]), changed([a, { ...b, canEdit: true }]), changed([a, { ...b, agentProfileId: 'c' }])]).toEqual([true, true, true]);
    expect(hasRunChanges({ ...initial, prompt: 'x' }, initial)).toBe(true);
  });

  it('finds the added agents that the API refused', () => {
    const agents = ['a', 'b', 'c'].map((agentProfileId) => ({ agentProfileId, canEdit: false }));
    const details = [{ field: 'agents.2.agentProfileId', code: 'not_found' }, { field: 'taskId', code: 'archived' }];
    const error = new ApiError({ status: 422, code: 'INVALID_REFERENCE', message: 'x', details, requestId: 'r' });
    expect(refusedAgentIds(error, agents)).toEqual(['c']);
    expect(submitFieldErrors(error, agents)).toEqual({ agents: expect.stringMatching(/no longer exists/), taskId: expect.any(String) });
  });

  it('names every field that is missing', () => {
    expect(validateRunForm({ ...emptyRunFormValues(), timeoutMinutes: '' }).errors).toEqual({
      projectId: 'Choose a project.',
      agentProfileId: 'Choose an agent profile.',
      prompt: 'Write what the agent should do.',
      timeoutMinutes: 'Enter 1 to 60 whole minutes.',
    });
  });

  it.each(['0', '61', '1.5', '-3', 'ten'])('refuses the time limit %s', (timeoutMinutes) => {
    expect(validateRunForm({ ...values, timeoutMinutes }).errors).toEqual({ timeoutMinutes: 'Enter 1 to 60 whole minutes.' });
  });

  it.each([
    ['PROJECT_PATH_REQUIRED', undefined, { projectId: /no local folder/ }],
    ['PROJECT_ARCHIVED', undefined, { projectId: /archived/ }],
    ['AGENT_PROFILE_DISABLED', undefined, { agentProfileId: /disabled/ }],
    ['INVALID_REFERENCE', [{ field: 'taskId', code: 'other_project' }, { field: 'projectId', code: 'not_found' }], { taskId: /another project/, projectId: /no longer exists/ }],
    ['INVALID_REFERENCE', [{ field: 'taskId', code: 'archived' }], { taskId: /archived/ }],
    ['INTERNAL_ERROR', undefined, {}],
  ])('puts the refusal %s on its field', (code, details, expected) => {
    const errors = submitFieldErrors(new ApiError({ status: 422, code, message: 'x', details, requestId: 'r' }));
    expect(Object.keys(errors).toSorted()).toEqual(Object.keys(expected).toSorted());
    for (const [field, pattern] of Object.entries(expected)) expect(errors[field]).toMatch(pattern);
  });
});

describe('run list query', () => {
  it('reads the filters from the address and ignores invalid values', () => {
    expect(parseListParams({ status: 'failed', taskId: 't', page: '2', sortBy: 'name' })).toMatchObject({
      status: 'failed',
      taskId: 't',
      page: 2,
      sortBy: 'createdAt',
    });
    expect(parseListParams({ status: 'archived' }).status).toBeUndefined();
  });

  it('writes only what differs from the defaults, and clears every filter', () => {
    const params = parseListParams({ status: 'failed', projectId: 'p', sortOrder: 'asc', page: '3' });
    expect(toRouterQuery(params)).toEqual({ status: 'failed', projectId: 'p', sortOrder: 'asc', page: '3' });
    expect(hasFilters(params)).toBe(true);
    expect(toRouterQuery(clearFilters(params))).toEqual({ sortOrder: 'asc' });
  });
});
