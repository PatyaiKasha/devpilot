// What the worker asks Git (ADR-005, decision 3): is the folder clean, and what
// did the agent change. It writes nothing to the repository: new objects and
// the index go to a temporary folder.
import { copyFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { isInside } from '@devpilot/api/shared';
import { EXECUTION_LIMITS, projectRelativePathSchema } from '@devpilot/contracts';

import { runCommand } from './run-command.js';
import { storableText } from './text.js';

/**
 * Settings of a repository that would start programs, or change the output.
 * The agent may be able to edit them: `include.path` can name a project file.
 */
const SAFE_CONFIG = Object.entries({
  'core.fsmonitor': 'false',
  'core.hooksPath': '/dev/null',
  'core.quotePath': 'false',
  'core.safecrlf': 'false',
  // Either could make a text file look binary, which hides its content.
  'core.attributesFile': '/dev/null',
  'core.bigFileThreshold': '512m',
}).flatMap(([key, value]) => ['-c', `${key}=${value}`]);

/** The filters of Git LFS. Any other may start a script of the project, which the agent can change. */
const SAFE_FILTERS = new Set(['git-lfs clean -- %f', 'git-lfs smudge -- %f', 'git-lfs filter-process']);

/** Lists of all files of a project. */
const LIST_MAX_BYTES = 200_000_000;

/** UTF-8 needs at most three bytes for one UTF-16 unit. */
const DIFF_MAX_BYTES = EXECUTION_LIMITS.DIFF_MAX * 3;

const CHANGES = Object.freeze({ A: 'added', D: 'deleted' });

export function createGit({ folder, env, signal }) {
  const gitEnv = { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' };

  async function git(args, { extraEnv, maxBytes, input, canTruncate = false, okCodes = [0] } = {}) {
    const { code, stdout, truncated } = await runCommand('git', [...SAFE_CONFIG, ...args], {
      cwd: folder,
      env: { ...gitEnv, ...extraEnv },
      signal,
      maxBytes,
      input,
    });
    if (truncated ? !canTruncate : !okCodes.includes(code)) throw new Error(`git ${args.find((arg) => !arg.startsWith('-'))} failed`);
    return { text: stdout.toString('utf8'), truncated };
  }

  const line = async (args) => (await git(args)).text.trimEnd();

  /**
   * Settings, as environment variables, that turn off every filter command but
   * those of Git LFS. Read each time: a run may change what is configured.
   */
  async function withoutFilters() {
    const { text } = await git(['config', '--null', '--get-regexp', '^filter\\..*\\.(clean|smudge|process|required)$'], { okCodes: [0, 1] });
    const entries = text.split('\0').filter(Boolean).map((entry) => {
      const [key, ...value] = entry.split('\n');
      return { key, name: key.slice(0, key.lastIndexOf('.')), value: value.join('\n') };
    });
    const isCommand = ({ key }) => !key.endsWith('.required');
    const unsafe = new Set(entries.filter((entry) => isCommand(entry) && !SAFE_FILTERS.has(entry.value)).map(({ name }) => name));
    const overrides = [...unsafe].flatMap((name) => [
      [`${name}.clean`, ''], [`${name}.smudge`, ''], [`${name}.process`, ''], [`${name}.required`, 'false'],
    ]);
    return Object.fromEntries([
      ['GIT_CONFIG_COUNT', String(overrides.length)],
      ...overrides.flatMap(([key, value], index) => [[`GIT_CONFIG_KEY_${index}`, key], [`GIT_CONFIG_VALUE_${index}`, value]]),
    ]);
  }

  /** Real places in the project of the files the agent wrote: it may have used a symbolic link inside it. */
  async function locate(writtenPaths) {
    const names = await Promise.all(
      writtenPaths.map(async (name) => {
        const file = path.resolve(folder, name);
        const parent = await realpath(path.dirname(file)).catch(() => path.dirname(file));
        const real = await realpath(file).catch(() => path.join(parent, path.basename(file)));
        return isInside(folder, real) ? path.relative(folder, real) : null;
      }),
    );
    return [...new Set(names.filter(Boolean))];
  }

  /**
   * Adds the files the agent wrote to the temporary index, also those that
   * `add --all` passes over: ignored files, files in another repository inside
   * the project, and files marked `assume-unchanged` or `skip-worktree`.
   */
  async function addWritten(writtenPaths, options) {
    const names = await locate(writtenPaths);
    if (names.length === 0) return;
    const written = new Set(names);
    const list = (items) => items.map((name) => `${name}\0`).join('');
    // `H` is an ordinary file; lower case is assume-unchanged, `S` skip-worktree.
    const { text } = await git(['ls-files', '-v', '-z'], { ...options, maxBytes: LIST_MAX_BYTES });
    const marked = text.split('\0').filter((entry) => /^[a-zS] /.test(entry)).map((entry) => entry.slice(2)).filter((name) => written.has(name));
    if (marked.length > 0) {
      for (const flag of ['--no-assume-unchanged', '--no-skip-worktree']) {
        await git(['update-index', flag, '-z', '--stdin'], { ...options, input: list(marked) });
      }
    }
    await git([...options.attributes, 'update-index', '--add', '--remove', '-z', '--stdin'], { ...options, input: list(names) });
  }

  return {
    /** The commit the folder is at. Throws when there is none yet. */
    headCommit: () => line(['rev-parse', '--verify', 'HEAD^{commit}']),

    /** Git does not show edits inside a submodule, and its own settings would apply there. */
    async hasSubmodules() {
      const { text } = await git(['ls-files', '--stage', '-z'], { maxBytes: LIST_MAX_BYTES });
      return text.split('\0').some((entry) => entry.startsWith('160000 '));
    },

    /** No changed, staged or new files; ignored files do not count. */
    async isClean() {
      const { text } = await git(['status', '--porcelain', '-z', '--untracked-files=normal'], {
        extraEnv: await withoutFilters(),
        maxBytes: 1_000_000,
        canTruncate: true,
      });
      return text === '';
    },

    /**
     * Everything that differs from `baseCommit`, new files included, and every
     * file of `writtenPaths`, even one that Git ignores.
     * `.gitattributes` is read from `baseCommit`: the agent could otherwise
     * edit it to hide the content of a change from the diff.
     */
    async changesSince(baseCommit, writtenPaths = []) {
      const temporary = await mkdtemp(path.join(tmpdir(), 'devpilot-diff-'));
      try {
        const inFolder = async (name) => path.resolve(folder, await line(['rev-parse', '--git-path', name]));
        const objects = await inFolder('objects');
        const extraEnv = {
          ...(await withoutFilters()),
          GIT_INDEX_FILE: path.join(temporary, 'index'),
          GIT_OBJECT_DIRECTORY: path.join(temporary, 'objects'),
          GIT_ALTERNATE_OBJECT_DIRECTORIES: /[:"\\]/.test(objects) ? JSON.stringify(objects) : objects,
        };
        await mkdir(extraEnv.GIT_OBJECT_DIRECTORY);
        // The copy keeps Git from reading every unchanged file again.
        await copyFile(await inFolder('index'), extraEnv.GIT_INDEX_FILE).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        });
        const attributes = `--attr-source=${baseCommit}`;
        await git([attributes, 'add', '--all'], { extraEnv });
        await addWritten(writtenPaths, { extraEnv, attributes: [attributes] });

        const diff = [attributes, 'diff', '--cached', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv'];
        const names = await git([...diff, '--name-status', '-z', baseCommit], { extraEnv });
        const patch = await git([...diff, '--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', baseCommit], {
          extraEnv,
          maxBytes: DIFF_MAX_BYTES,
          canTruncate: true,
        });

        const fields = names.text.split('\0');
        const files = [];
        for (let index = 0; index + 1 < fields.length; index += 2) {
          files.push({ path: storableText(fields[index + 1], Infinity), change: CHANGES[fields[index][0]] ?? 'modified' });
        }
        const changedFiles = files
          .filter((file) => projectRelativePathSchema.safeParse(file.path).success)
          .slice(0, EXECUTION_LIMITS.CHANGED_FILES_MAX);
        return {
          changedFiles,
          omittedFiles: files.length - changedFiles.length,
          diff: storableText(patch.text, EXECUTION_LIMITS.DIFF_MAX),
          diffTruncated: patch.truncated || patch.text.length > EXECUTION_LIMITS.DIFF_MAX,
        };
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    },
  };
}
