import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isSupportedVersion } from '../src/agent/claude-checks.js';
import { createEventTranslator } from '../src/agent/claude-events.js';
import { ConfigError, loadConfig } from '../src/config.js';
import { childEnv } from '../src/system/child-env.js';
import { createGit } from '../src/system/git.js';
import { runCommand } from '../src/system/run-command.js';

import { RESULT } from './fake-claude.js';
import { createWorkspace, git } from './helpers.js';

describe('settings', () => {
  const valid = { DATABASE_URL: 'postgresql://u:hidden@127.0.0.1/db', AUTH_ADAPTER: 'local' };

  it('reads the settings of the worker only', () => {
    expect(loadConfig({ ...valid, PROJECT_ROOTS: '/a, /b', OTHER: 'x' })).toEqual({
      databaseUrl: valid.DATABASE_URL, projectRoots: ['/a', '/b'], claudeCommand: 'claude',
    });
  });

  it.each([['AUTH_ADAPTER', 'supabase'], ['DATABASE_URL', 'mysql://hidden'], ['PROJECT_ROOTS', '/'], ['CLAUDE_CODE_PATH', './claude']])(
    'refuses a wrong %s without printing it', (key, value) => {
      const load = () => loadConfig({ ...valid, [key]: value });
      expect(load).toThrow(ConfigError);
      expect(load).toThrow(key);
      expect(load).not.toThrow(/hidden|supabase/);
    });

  it.each([['2.1.355 (Claude Code)', true], ['2.1.1000', true], ['2.2.0', true], ['10.0.0', true], ['2.1.99', false], ['1.9.999', false], ['', false]])(
    'version %s: %s', (text, expected) => expect(isSupportedVersion(text)).toBe(expected));
});

describe('with a project folder', () => {
  let workspace;
  beforeEach(() => { workspace = createWorkspace(); });
  afterEach(() => workspace.remove());

  it('keeps folders the agent can write to out of PATH', () => {
    const { base, root, project } = workspace;
    mkdirSync(path.join(project, 'bin'));
    symlinkSync(path.join(project, 'bin'), path.join(base, 'link'));
    const PATH = ['/usr/bin', path.join(project, 'bin'), path.join(base, 'link'), '.', '', `${root}-other`].join(':');
    expect(childEnv({ PATH, HOME: '/h', ANTHROPIC_AUTH_TOKEN: 'x', DATABASE_URL: 'y' }, [root])).toEqual({
      PATH: `/usr/bin:${root}-other`, HOME: '/h',
    });
  });

  it('never searches the project for a program when no folder of PATH is left', async () => {
    const { root, project } = workspace;
    const program = path.join(project, 'git');
    writeFileSync(program, '#!/bin/sh\necho from the project\n');
    chmodSync(program, 0o755);
    for (const PATH of [project, '', undefined]) {
      await expect(runCommand('git', ['--version'], { cwd: project, env: childEnv({ PATH }, [root]) })).rejects.toThrow(/ENOTDIR|ENOENT|EACCES/);
    }
  });

  it('refuses a CLI inside the project roots, also behind a symbolic link', () => {
    const { base, root, project } = workspace;
    const file = path.join(project, 'claude');
    writeFileSync(file, '');
    symlinkSync(file, path.join(base, 'claude'));
    const load = (CLAUDE_CODE_PATH) => loadConfig({ DATABASE_URL: 'postgresql://h/db', AUTH_ADAPTER: 'local', PROJECT_ROOTS: root, CLAUDE_CODE_PATH });
    expect(() => load(file)).toThrow(/CLAUDE_CODE_PATH/);
    expect(() => load(path.join(base, 'claude'))).toThrow(/CLAUDE_CODE_PATH/);
    expect(load(path.join(base, 'other')).claudeCommand).toBe(path.join(base, 'other'));
  });

  const changes = async (change, writtenPaths) => {
    const folder = workspace.project;
    const reader = createGit({ folder, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    const base = await reader.headCommit();
    change((name, text) => writeFileSync(path.join(folder, name), text), folder);
    return reader.changesSince(base, writtenPaths);
  };

  it('shows content that .gitattributes tries to hide', async () => {
    const { diff, changedFiles } = await changes((write) => {
      write('.gitattributes', '* -diff\n');
      write('a.txt', 'visible\n');
    });
    expect(diff).toContain('+visible');
    expect(changedFiles).toEqual([
      { path: '.gitattributes', change: 'added', ignored: false }, { path: 'a.txt', change: 'modified', ignored: false },
    ]);
  });

  it('starts no program named in the configuration of the repository', async () => {
    const marker = path.join(workspace.base, 'ran');
    const script = path.join(workspace.base, 'script');
    writeFileSync(script, `#!/bin/sh\ntouch ${marker}\n`);
    chmodSync(script, 0o755);
    const { diff } = await changes((write, folder) => {
      git(folder, 'config', 'core.fsmonitor', script);
      git(folder, 'config', 'diff.external', script);
      git(folder, 'config', 'diff.x.textconv', script);
      git(folder, 'config', 'hook.mine.event', 'post-index-change');
      git(folder, 'config', 'hook.mine.command', script);
      write('.gitattributes', '* diff=x\n');
      write('a.txt', 'changed\n');
    });
    expect(diff).toContain('+changed');
    expect(existsSync(marker)).toBe(false);
  });

  it.each(['clean', 'process'])('starts no %s filter, which could be a script of the project', async (kind) => {
    const { project, base } = workspace;
    const marker = path.join(base, 'ran');
    writeFileSync(path.join(project, '.gitattributes'), '*.txt filter=a.b=c\n');
    git(project, 'add', '.');
    git(project, 'commit', '-qm', 'attributes');
    // As the agent could do it: a project file that the repository includes.
    git(project, 'config', 'include.path', '../settings');
    const { diff } = await changes((write, folder) => {
      write('script', `#!/bin/sh\ntouch ${marker}\ncat\n`);
      chmodSync(path.join(folder, 'script'), 0o755);
      write('settings', `[filter "a.b=c"]\n\t${kind} = ./script\n\trequired = true\n`);
      write('a.txt', 'changed\n');
    });
    expect(diff).toContain('+changed');
    expect(existsSync(marker)).toBe(false);
  });

  it('shows content that an included setting tries to hide', async () => {
    git(workspace.project, 'config', 'include.path', '../settings');
    const { diff } = await changes((write) => {
      write('attributes', '* -diff\n');
      write('settings', '[core]\n\tattributesFile = attributes\n\tbigFileThreshold = 1\n');
      write('a.txt', 'visible\n');
    });
    expect(diff).toContain('+visible');
  });

  it.each(['--assume-unchanged', '--skip-worktree'])('shows a written file marked %s, and leaves the mark', async (flag) => {
    git(workspace.project, 'update-index', flag, 'a.txt');
    const marks = git(workspace.project, 'ls-files', '-v');
    const { diff } = await changes((write) => write('a.txt', 'changed\n'), ['a.txt']);
    expect(diff).toContain('-original\n+changed');
    expect(git(workspace.project, 'ls-files', '-v')).toBe(marks);
  });

  it('shows written files in an ignored repository and behind a link, and none that is unchanged or outside', async () => {
    const { base } = workspace;
    writeFileSync(path.join(base, 'outside.txt'), 'OUTSIDE\n');
    const { changedFiles, changesTree } = await changes((write, folder) => {
      write('.git/info/exclude', 'ignored.txt\ninner/\nlink\nout\n');
      git(folder, 'init', '-q', 'inner');
      write('inner/file', 'x\n');
      symlinkSync('inner', path.join(folder, 'link'));
      write('link/other', 'y\n');
      symlinkSync(path.join(base, 'outside.txt'), path.join(folder, 'out'));
    }, ['inner/file', 'link/other', 'out', 'a.txt', 'gone.txt']);
    expect(changedFiles).toEqual([
      { path: 'inner/file', change: 'added', ignored: true }, { path: 'inner/other', change: 'added', ignored: true },
    ]);
    expect(changesTree, 'ignored files only').toBeNull();
  });

  it('cuts a long diff, and keeps odd names and bytes storable', async () => {
    const { diff, diffTruncated, changedFiles, changesTree } = await changes((write, folder) => {
      git(folder, 'rm', '-q', '--cached', 'a.txt');
      write('naïve "name".txt', 'é'.repeat(EXECUTION_LIMITS.DIFF_MAX * 2));
    });
    expect(diff).toHaveLength(EXECUTION_LIMITS.DIFF_MAX);
    expect(diffTruncated).toBe(true);
    expect(changedFiles).toEqual([{ path: 'naïve "name".txt', change: 'added', ignored: false }]);
    expect(changesTree, 'a cut diff').toBeNull();
  });

  it.each([
    ['nothing changed', () => {}],
    ['the list of files is not complete', (write) => { for (let n = 0; n < EXECUTION_LIMITS.CHANGED_FILES_MAX; n += 1) write(`${n}.txt`, ''); }],
    ['another repository was added', (write, folder) => { git(folder, 'init', '-q', 'inner'); git(path.join(folder, 'inner'), 'commit', '-q', '--allow-empty', '-m', 'x'); }],
  ])('has no tree to commit when %s', async (_name, change) => {
    expect((await changes(change)).changesTree).toBeNull();
  });

  it('writes nothing to the repository', async () => {
    const before = git(workspace.project, 'count-objects', '-v');
    await changes((write) => write('b.txt', 'new\n'));
    expect(git(workspace.project, 'count-objects', '-v')).toBe(before);
    expect(git(workspace.project, 'status', '--porcelain')).toBe('?? b.txt\n');
  });
});

describe('event translator', () => {
  const use = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name, input }] } });
  const answer = (extra = {}) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'x' }] }, ...extra });

  it.each([
    ['Read', { file_path: '/p/src/a.js' }, 'read', 'src/a.js'],
    ['Grep', { pattern: 'x' }, 'search', null],
    ['Glob', { path: '/p' }, 'search', null],
    ['Write', { file_path: '/p/../q' }, 'write', null],
    ['Read', { file_path: '/project/a' }, 'read', null],
    ['Unknown', null, 'other', null],
  ])('%s %j', (name, input, tool, expected) => {
    const translator = createEventTranslator('/p');
    expect(translator.translate(use(name, input))).toEqual([]);
    expect(translator.translate(answer())).toEqual([{ type: 'tool_used', payload: { tool, path: expected, succeeded: true } }]);
  });

  it('recognizes both forms of a denial', () => {
    const translator = createEventTranslator('/p');
    translator.translate(use('Edit', { file_path: '/p/.env' }));
    translator.translate({ type: 'system', subtype: 'permission_denied', tool_use_id: 't' });
    expect(translator.translate(answer())[0].type).toBe('action_denied');
    translator.translate(use('Edit', { file_path: '/p/.env' }));
    expect(translator.translate(answer({ tool_result_meta: [{ id: 't', permission_decision: { decision: 'reject' } }] }))[0].type).toBe('action_denied');
  });

  it('makes text storable and cuts it at the limit', () => {
    const translator = createEventTranslator('/p');
    const text = `\0\uD800${'x'.repeat(EXECUTION_LIMITS.EVENT_TEXT_MAX)}`;
    const [event] = translator.translate({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
    expect(event.payload.text).toHaveLength(EXECUTION_LIMITS.EVENT_TEXT_MAX);
    expect(event.payload.text.startsWith('\uFFFD\uFFFDx')).toBe(true);
  });

  it.each([
    [{}, true], [{ is_error: true }, false], [{ terminal_reason: 'max_turns' }, false], [{ subtype: 'error_during_execution' }, false],
  ])('a result with %j succeeded: %s', (change, expected) => {
    const translator = createEventTranslator('/p');
    translator.translate({ ...RESULT, ...change });
    expect(translator.succeeded()).toBe(expected);
  });
});
