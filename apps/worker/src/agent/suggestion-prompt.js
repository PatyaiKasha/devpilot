// The input of the call that suggests a commit message, and what is taken from its answer.
import { EXECUTION_LIMITS } from '@devpilot/contracts';

import { storableText } from '../system/text.js';

/** About 20,000 tokens: enough for an ordinary run, and little of the plan limit. */
export const DIFF_BUDGET = 60_000;
const SUBJECT_MAX = 72;

/**
 * A diff of at most about `budget` characters. The longest files are cut, all
 * to the same length, so a big generated file does not push out the others.
 */
export function shortenDiff(diff, budget = DIFF_BUDGET) {
  if (diff.length <= budget) return diff;
  // Every line of content starts with a space, "+", "-" or a backslash, so only a header starts like this.
  const files = diff.split(/(?<=\n)(?=diff --git )/);
  let left = budget;
  let limit = 0;
  for (const [index, length] of files.map((file) => file.length).toSorted((a, b) => a - b).entries()) {
    limit = Math.floor(left / (files.length - index));
    if (length > limit) break;
    left -= length;
  }
  return files
    .map((file) => (file.length <= limit ? file : `${file.slice(0, limit)}\n[${file.length - limit} more characters of this file were left out]\n`))
    .join('');
}

const section = (name, text) => (text ? `<${name}>\n${text}\n</${name}>` : null);

/** The list of files is always complete; files that Git ignores are not in it, as they are not in the commit. */
export function buildSuggestionPrompt({ subjects, taskTitle, request, changedFiles, diff }) {
  return [
    'Write the commit message for these changes.',
    section('last_commits', subjects.join('\n')),
    section('task', taskTitle),
    section('request', request),
    section('changed_files', changedFiles.filter((file) => !file.ignored).map((file) => `${file.change} ${file.path}`).join('\n')),
    section('diff', shortenDiff(diff)),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Control characters except the line feed and tab, and invisible ones, which could hide a part of the message. */
const HIDDEN = /[^\P{Cc}\n\t]|\p{Cf}/gu;
/** `Co-authored-by:` and the like: the author is the owner alone (ADR-005). */
const TRAILER = /^[a-z]+(?:-[a-z]+)*-by:/i;

/** The message as it can be committed, or null when the answer holds none. */
export function cleanSuggestion(answer) {
  const lines = answer
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll(HIDDEN, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !line.startsWith('```') && !TRAILER.test(line));
  const [first, ...rest] = lines.join('\n').trim().split('\n');
  if (first === '') return null;
  const characters = [...first];
  const subject = characters.length > SUBJECT_MAX ? `${characters.slice(0, SUBJECT_MAX - 1).join('')}…` : first;
  const body = rest.join('\n').trim();
  return storableText(body === '' ? subject : `${subject}\n\n${body}`, EXECUTION_LIMITS.COMMIT_MESSAGE_MAX).trimEnd();
}
