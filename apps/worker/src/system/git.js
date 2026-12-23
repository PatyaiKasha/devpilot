// What the worker asks Git (ADR-005, decision 3): is the folder clean, and what
// did the agent change. It writes nothing to the repository: new objects and
// the index go to a temporary folder.
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { EXECUTION_LIMITS, projectRelativePathSchema } from '@devpilot/contracts';

import { runCommand } from './run-command.js';
import { storableText } from './text.js';

/** Settings of a repository that would start programs, or change the output. */
const SAFE_CONFIG = Object.entries({
  'core.fsmonitor': 'false',
  'core.hooksPath': '/dev/null',
  'core.quotePath': 'false',
  'core.safecrlf': 'false',
}).flatMap(([key, value]) => ['-c', `${key}=${value}`]);

/** UTF-8 needs at most three bytes for one UTF-16 unit. */
const DIFF_MAX_BYTES = EXECUTION_LIMITS.DIFF_MAX * 3;

const CHANGES = Object.freeze({ A: 'added', D: 'deleted' });

export function createGit({ folder, env, signal }) {
  const gitEnv = { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };

  async function git(args, { extraEnv, maxBytes, canTruncate = false } = {}) {
    const { code, stdout, truncated } = await runCommand('git', [...SAFE_CONFIG, ...args], {
      cwd: folder,
      env: { ...gitEnv, ...extraEnv },
      signal,
      maxBytes,
    });
    if (truncated ? !canTruncate : code !== 0) throw new Error(`git ${args.find((arg) => !arg.startsWith('-'))} failed`);
    return { text: stdout.toString('utf8'), truncated };
  }

  const line = async (args) => (await git(args)).text.trimEnd();

  return {
    /** The commit the folder is at. Throws when there is none yet. */
    headCommit: () => line(['rev-parse', '--verify', 'HEAD^{commit}']),

    /** No changed, staged or new files; ignored files do not count. */
    async isClean() {
      const { text } = await git(['status', '--porcelain', '-z', '--untracked-files=normal'], { maxBytes: 1_000_000, canTruncate: true });
      return text === '';
    },

    /**
     * Everything that differs from `baseCommit`, new files included.
     * `.gitattributes` is read from `baseCommit`: the agent could otherwise
     * edit it to hide the content of a change from the diff.
     */
    async changesSince(baseCommit) {
      const temporary = await mkdtemp(path.join(tmpdir(), 'devpilot-diff-'));
      try {
        const inFolder = async (name) => path.resolve(folder, await line(['rev-parse', '--git-path', name]));
        const objects = await inFolder('objects');
        const extraEnv = {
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
