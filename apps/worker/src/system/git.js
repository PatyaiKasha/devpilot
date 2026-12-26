// What the worker asks Git (ADR-005, decision 3): is the folder clean, and what
// did the agent change. This writes nothing to the repository: new objects and
// the index go to a temporary folder. Only the steps of a commit that the owner
// asked for (ADR-005, addition) write to it: `writeCommit`, `moveHead` and
// `refreshIndex`.
import { access, copyFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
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
  // A commit needs the name and email of the owner, not a guess from the computer.
  'user.useConfigOnly': 'true',
  'i18n.commitEncoding': 'UTF-8',
}).flatMap(([key, value]) => ['-c', `${key}=${value}`]);

/** The filters of Git LFS. Any other may start a script of the project, which the agent can change. */
const SAFE_FILTERS = new Set(['git-lfs clean -- %f', 'git-lfs smudge -- %f', 'git-lfs filter-process']);

/** Lists of all files of a project. */
const LIST_MAX_BYTES = 200_000_000;

/** UTF-8 needs at most three bytes for one UTF-16 unit. */
const DIFF_MAX_BYTES = EXECUTION_LIMITS.DIFF_MAX * 3;

/** Files and folders of `.git` that exist while such an operation waits to be continued. */
const UNFINISHED_OPERATIONS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];

const list = (names) => names.map((name) => `${name}\0`).join('');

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
    return { code, text: stdout.toString('utf8'), truncated };
  }

  const line = async (args) => (await git(args)).text.trimEnd();

  /** Whether a command that answers with its exit code said yes. */
  const succeeds = async (args, options) => (await git(args, { ...options, okCodes: [0, 1, 128, 129] })).code === 0;

  const inGitFolder = async (name) => path.resolve(folder, await line(['rev-parse', '--git-path', name]));

  /**
   * Programs named in the configuration that `SAFE_CONFIG` cannot turn off,
   * because their settings have names of their own: filters, and hooks
   * (`hook.<name>.command`, which `core.hooksPath` does not cover). Read each
   * time: a run may change what is configured.
   */
  async function findPrograms() {
    const pattern = '^(filter\\..*\\.(clean|smudge|process|required)|hook\\..*\\.(command|event|enabled))$';
    const { text } = await git(['config', '--null', '--get-regexp', pattern], { okCodes: [0, 1] });
    const entries = text.split('\0').filter(Boolean).map((entry) => {
      const [key, ...value] = entry.split('\n');
      return { key, name: key.slice(0, key.lastIndexOf('.')), value: value.join('\n') };
    });
    const isHook = ({ key }) => key.startsWith('hook.');
    const isUnsafeFilter = (entry) => !isHook(entry) && !entry.key.endsWith('.required') && !SAFE_FILTERS.has(entry.value);
    const names = (matches) => [...new Set(entries.filter(matches).map(({ name }) => name))];
    return { hooks: names(isHook), unsafeFilters: names(isUnsafeFilter) };
  }

  /** Settings, as environment variables, that turn off those programs, except the filters of Git LFS. */
  async function withoutPrograms() {
    const { hooks, unsafeFilters } = await findPrograms();
    const overrides = [
      ...hooks.map((name) => [`${name}.enabled`, 'false']),
      ...unsafeFilters.flatMap((name) => [
        [`${name}.clean`, ''], [`${name}.smudge`, ''], [`${name}.process`, ''], [`${name}.required`, 'false'],
      ]),
    ];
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
   * Runs `work(options)` with `options` for `git` that name a temporary copy of
   * the index. New objects go to a temporary folder too, unless `keepObjects`.
   */
  async function withTemporaryIndex(work, { keepObjects = false } = {}) {
    const temporary = await mkdtemp(path.join(tmpdir(), 'devpilot-diff-'));
    try {
      const extraEnv = { ...(await withoutPrograms()), GIT_INDEX_FILE: path.join(temporary, 'index') };
      if (!keepObjects) {
        const objects = await inGitFolder('objects');
        extraEnv.GIT_OBJECT_DIRECTORY = path.join(temporary, 'objects');
        extraEnv.GIT_ALTERNATE_OBJECT_DIRECTORIES = /[:"\\]/.test(objects) ? JSON.stringify(objects) : objects;
        await mkdir(extraEnv.GIT_OBJECT_DIRECTORY);
      }
      await copyIndex(extraEnv.GIT_INDEX_FILE);
      return await work({ extraEnv });
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }

  /** The copy keeps Git from reading every unchanged file again. */
  async function copyIndex(target) {
    await copyFile(await inGitFolder('index'), target).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  /** Files of an index by the tag of `ls-files -v`: `H` is an ordinary file; lower case is assume-unchanged, `S` skip-worktree. */
  async function listByTag(tag, options) {
    const { text } = await git(['ls-files', '-v', '-z'], { ...options, maxBytes: LIST_MAX_BYTES });
    return text.split('\0').filter((entry) => tag.test(entry[0])).map((entry) => entry.slice(2));
  }

  /**
   * Puts everything that Git does not ignore into the temporary index and
   * returns its tree. `add --all` passes over files marked `assume-unchanged`
   * or `skip-worktree`, so those the agent wrote (`names`) are added after it.
   */
  async function stageChanges(names, { attributes, ...options }) {
    await git([attributes, 'add', '--all'], options);
    if (names.length > 0) {
      const written = new Set(names);
      const marked = (await listByTag(/[a-zS]/, options)).filter((name) => written.has(name));
      if (marked.length > 0) {
        for (const flag of ['--no-assume-unchanged', '--no-skip-worktree']) {
          await git(['update-index', flag, '-z', '--stdin'], { ...options, input: list(marked) });
        }
        await stageFiles(marked, { attributes, ...options });
      }
    }
    return (await git(['write-tree'], options)).text.trimEnd();
  }

  /** Adds these files to the temporary index, also ones that Git ignores or that are in another repository inside the project. */
  const stageFiles = (names, { attributes, ...options }) =>
    git([attributes, 'update-index', '--add', '--remove', '-z', '--stdin'], { ...options, input: list(names) });

  /** Git does not show edits inside a submodule, and its own settings would apply there. */
  async function hasSubmodules(options) {
    const { text } = await git(['ls-files', '--stage', '-z'], { ...options, maxBytes: LIST_MAX_BYTES });
    return text.split('\0').some((entry) => entry.startsWith('160000 '));
  }

  /**
   * `.gitattributes` is read from the base commit: the agent could otherwise
   * edit it to hide the content of a change from the diff.
   */
  const attributesOf = (baseCommit) => `--attr-source=${baseCommit}`;

  /**
   * Ignored files are not in `tree`, so their content cannot be in this diff,
   * whatever their names are. Null when it cannot be read: a run must not fail for it.
   */
  async function committableDiff(diff, { baseCommit, tree, extraEnv, closed }) {
    const args = diff.filter((arg) => arg !== '--cached');
    const exclude = closed.map((pattern) => `:(top,exclude,icase,glob)**/${pattern}`);
    const command = [...args, '--src-prefix=a/', '--dst-prefix=b/', baseCommit, tree, '--', ':(top)', ...exclude];
    return git(command, { extraEnv, maxBytes: DIFF_MAX_BYTES }).then(({ text }) => text, () => null);
  }

  /** Moves an index from the base commit to `target`; false when it holds something else, which stays as it is. */
  const moveIndex = (baseCommit, target, options) => succeeds(['read-tree', '-i', '-m', baseCommit, target], options);

  return {
    /** The commit the folder is at. Throws when there is none yet. */
    headCommit: () => line(['rev-parse', '--verify', 'HEAD^{commit}']),

    hasSubmodules: () => hasSubmodules(),

    /** The first lines of the last messages up to `commit`, newest first. A configured signature check would start a program. */
    async lastSubjects(commit, count) {
      const text = await line(['log', `--max-count=${count}`, '--no-show-signature', '--no-color', '--format=%s', commit, '--']);
      return text.split('\n').filter(Boolean);
    },

    /** No changed, staged or new files; ignored files do not count. */
    async isClean() {
      const { text } = await git(['status', '--porcelain', '-z', '--untracked-files=normal'], {
        extraEnv: await withoutPrograms(),
        maxBytes: 1_000_000,
        canTruncate: true,
      });
      return text === '';
    },

    /**
     * Everything that differs from `baseCommit`, new files included, and every
     * file of `writtenPaths`, even one that Git ignores: those are `ignored`.
     * `changesTree` is the Git tree with the changes, without ignored files. It
     * is null when there is nothing to commit, or when the list or the diff
     * does not show everything. `committableDiff` is the diff of that tree,
     * without the content of files that match a pattern of `closed`.
     */
    changesSince: (baseCommit, writtenPaths = [], { closed = [] } = {}) =>
      withTemporaryIndex(async ({ extraEnv }) => {
        const attributes = attributesOf(baseCommit);
        const written = await locate(writtenPaths);
        const tree = await stageChanges(written, { extraEnv, attributes });
        if (written.length > 0) await stageFiles(written, { extraEnv, attributes });

        const diff = [attributes, 'diff', '--cached', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv'];
        const names = await git([...diff, '--name-status', '-z', baseCommit], { extraEnv });
        const ignored = await git([...diff, '--name-only', '-z', tree], { extraEnv });
        const patch = await git([...diff, '--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', baseCommit], {
          extraEnv,
          maxBytes: DIFF_MAX_BYTES,
          canTruncate: true,
        });

        const ignoredNames = new Set(ignored.text.split('\0'));
        const fields = names.text.split('\0');
        const files = [];
        for (let index = 0; index + 1 < fields.length; index += 2) {
          const name = fields[index + 1];
          files.push({ path: storableText(name, Infinity), change: CHANGES[fields[index][0]] ?? 'modified', ignored: ignoredNames.has(name) });
        }
        const changedFiles = files
          .filter((file) => projectRelativePathSchema.safeParse(file.path).success)
          .slice(0, EXECUTION_LIMITS.CHANGED_FILES_MAX);
        const omittedFiles = files.length - changedFiles.length;
        const diffTruncated = patch.truncated || patch.text.length > EXECUTION_LIMITS.DIFF_MAX;
        const isShownInFull = !diffTruncated && omittedFiles === 0 && files.length < EXECUTION_LIMITS.CHANGED_FILES_MAX;
        const canCommit =
          isShownInFull && tree !== (await line(['rev-parse', `${baseCommit}^{tree}`])) && !(await hasSubmodules({ extraEnv }));
        const changesTree = canCommit ? tree : null;
        return {
          changedFiles,
          omittedFiles,
          diff: storableText(patch.text, EXECUTION_LIMITS.DIFF_MAX),
          diffTruncated,
          changesTree,
          committableDiff: canCommit ? await committableDiff(diff, { baseCommit, tree, extraEnv, closed }) : null,
        };
      }),

    /** Filters that `add` would need, but that could start a program of the project. */
    hasUnsafeFilters: async () => (await findPrograms()).unsafeFilters.length > 0,

    /** A merge, rebase, cherry-pick or revert that waits to be continued. */
    async hasUnfinishedOperation() {
      for (const name of UNFINISHED_OPERATIONS) {
        const exists = await access(await inGitFolder(name)).then(() => true, () => false);
        if (exists) return true;
      }
      return false;
    },

    /** Whether Git knows the name and email for a commit. */
    async hasAuthor() {
      return (await succeeds(['var', 'GIT_AUTHOR_IDENT'])) && (await succeeds(['var', 'GIT_COMMITTER_IDENT']));
    },

    /**
     * Whether the changes in the folder still are `tree`, and nothing else is
     * staged. Leaves the repository as it is.
     */
    hasSameChanges: ({ baseCommit, tree, writtenPaths }) =>
      withTemporaryIndex(async ({ extraEnv }) => {
        const attributes = attributesOf(baseCommit);
        if ((await stageChanges(await locate(writtenPaths), { extraEnv, attributes })) !== tree) return false;
        await copyIndex(extraEnv.GIT_INDEX_FILE);
        return moveIndex(baseCommit, tree, { extraEnv });
      }),

    /**
     * Writes the changes and a commit of `tree` to the object database and
     * returns its hash, or null when the changes are not `tree` any more. No
     * branch points to the commit yet. `commit-tree` starts no hook, editor or
     * signing program. The same input gives the same hash.
     */
    writeCommit: ({ baseCommit, tree, writtenPaths, message, date }) =>
      withTemporaryIndex(
        async ({ extraEnv }) => {
          const attributes = attributesOf(baseCommit);
          if ((await stageChanges(await locate(writtenPaths), { extraEnv, attributes })) !== tree) return null;
          const time = gitDate(date);
          const { text } = await git(['commit-tree', '--no-gpg-sign', '-p', baseCommit, '-F', '-', tree], {
            extraEnv: { ...extraEnv, GIT_AUTHOR_DATE: time, GIT_COMMITTER_DATE: time },
            input: `${message.toWellFormed()}\n`,
          });
          return text.trimEnd();
        },
        { keepObjects: true },
      ),

    /** Moves `HEAD`, and the branch it names, from `baseCommit` to `commit`. False when it was somewhere else. */
    async moveHead({ baseCommit, commit, message }) {
      const subject = message.split('\n', 1)[0].slice(0, 100).toWellFormed();
      return succeeds(['update-ref', '-m', `commit: ${subject}`, 'HEAD', commit, baseCommit], { extraEnv: await withoutPrograms() });
    },

    /** Whether `HEAD` or a branch contains this commit. */
    async contains(commit) {
      if (await succeeds(['merge-base', '--is-ancestor', commit, 'HEAD'])) return true;
      const { text } = await git(['for-each-ref', '--count=1', `--contains=${commit}`, 'refs/heads'], { okCodes: [0, 1, 128, 129] });
      return text !== '';
    },

    /** Brings the index of the repository from `baseCommit` to `commit`, so that `git status` is clean. */
    async refreshIndex({ baseCommit, commit }) {
      const extraEnv = await withoutPrograms();
      // `read-tree` keeps the mark skip-worktree of a changed file, but not assume-unchanged.
      const assumed = new Set(await listByTag(/[a-z]/, { extraEnv }));
      if (!(await moveIndex(baseCommit, commit, { extraEnv }))) return false;
      const unmarked = assumed.size > 0 ? (await listByTag(/[A-Z]/, { extraEnv })).filter((name) => assumed.has(name)) : [];
      if (unmarked.length > 0) await git(['update-index', '--assume-unchanged', '-z', '--stdin'], { extraEnv, input: list(unmarked) });
      await git(['update-index', '-q', '--refresh'], { extraEnv, okCodes: [0, 1] });
      return true;
    },
  };
}

/** A date as Git stores it: seconds, and the time zone of this computer. */
function gitDate(date) {
  const minutes = -date.getTimezoneOffset();
  const two = (value) => String(Math.trunc(value)).padStart(2, '0');
  const zone = `${minutes < 0 ? '-' : '+'}${two(Math.abs(minutes) / 60)}${two(Math.abs(minutes) % 60)}`;
  return `@${Math.floor(date.getTime() / 1000)} ${zone}`;
}
