// How runs (agent executions, contract §7.8) are shown. The values come from
// the contract enums; only the words and tones live here.
import { EXECUTION_LIMITS, EXECUTION_STATUSES, isFinalExecutionStatus } from '@devpilot/contracts';

import { agentsParam } from './run-agents.js';

const STATUS_DISPLAY = {
  queued: { label: 'Queued', tone: 'neutral' },
  starting: { label: 'Starting', tone: 'info' },
  running: { label: 'Running', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** `[{ value, label }]` in contract order. */
export const RUN_STATUS_OPTIONS = Object.freeze(
  EXECUTION_STATUSES.map((value) => ({ value, label: STATUS_DISPLAY[value].label })),
);

export const statusLabel = (status) => STATUS_DISPLAY[status].label;

/** A run whose cancel was requested, but whose process has not stopped yet. */
export function isCancelling(run) {
  return run.cancelRequestedAt !== null && !isFinalExecutionStatus(run.status);
}

/** `{ label, tone }` of a run, "Cancelling" included. */
export function runStatusDisplay(run) {
  return isCancelling(run) ? { label: 'Cancelling', tone: 'warning' } : STATUS_DISPLAY[run.status];
}

/** Why a run failed and what to do about it, by `failure.code`. */
export const FAILURE_MESSAGES = Object.freeze({
  queue_expired: `The run waited in the queue for more than ${EXECUTION_LIMITS.QUEUE_HOURS_MAX} hours, so it was not started. Check that the worker is running, then start a new run.`,
  cli_unavailable: 'Claude Code is missing, too old or did not start. Install or update it on this computer, then start a new run.',
  not_signed_in: 'Claude Code is not signed in. Sign in with your subscription in a terminal, then start a new run.',
  vendor_key_in_use: 'Claude Code would use an API key instead of your subscription, so the run was stopped. Remove the key from its settings, then start a new run.',
  plan_limit_reached: 'The limit of your Claude plan was reached.',
  project_path_unavailable: 'The local folder of the project is missing or no longer allowed. Check it in the project settings.',
  working_tree_not_clean: 'The project folder has uncommitted changes, so the agent was not started. Commit or stash them, then start a new run.',
  timed_out: 'The time limit was reached and the agent was stopped. Its changes so far are below.',
  worker_stopped: 'The worker stopped during the run. The changes that could be stored are below.',
  agent_limit_reached: `The main agent tried to start other agents more than ${EXECUTION_LIMITS.AGENT_CALLS_MAX} times, so the run was stopped. The changes so far are below.`,
  agent_failed: 'The agent stopped with an error.',
});

/** Why the commit was not made and what to do about it, by `commit.failure.code`. */
export const COMMIT_FAILURE_MESSAGES = Object.freeze({
  request_expired: `The request waited for the worker for more than ${EXECUTION_LIMITS.QUEUE_HOURS_MAX} hours. Check that the worker is running, then try again.`,
  project_path_unavailable: 'The local folder of the project is missing or no longer allowed. Check it in the project settings.',
  filter_not_allowed: 'Git has a filter other than Git LFS in its settings. DevPilot does not start such programs: commit the changes yourself.',
  head_moved: 'The project is at another commit than the one the run started from. Commit the changes yourself, if they are not in it already.',
  changes_differ: 'The files or the staged changes are not the ones shown here any more. Undo your own edits and try again, or commit the changes yourself.',
  author_unknown: 'Git does not know who you are. Set user.name and user.email for the project, then try again.',
  commit_failed: 'Git could not make the commit. Check the project folder with git status, then try again.',
});

const COMMIT_SUBJECT_MAX = 72;

/** The message a commit starts with: the title of the task, or the first line of the request. */
export function defaultCommitMessage(run, task) {
  const line = (task?.title ?? run.prompt).split('\n', 1)[0].trim();
  const characters = [...line];
  return characters.length > COMMIT_SUBJECT_MAX ? `${characters.slice(0, COMMIT_SUBJECT_MAX - 1).join('')}…` : line;
}

const TOOL_WORDS = {
  read: { done: 'Read', failed: 'Could not read', denied: 'read' },
  search: { done: 'Searched', failed: 'Could not search', denied: 'search' },
  edit: { done: 'Edited', failed: 'Could not edit', denied: 'edit' },
  write: { done: 'Wrote', failed: 'Could not write', denied: 'write' },
  other: { done: 'Used another tool', failed: 'Another tool failed', denied: 'use another tool' },
};

/** The words of a `tool_used` or `action_denied` event, without its path. */
export function toolEventText(event) {
  const words = TOOL_WORDS[event.tool];
  if (event.type === 'action_denied') return `Denied: ${words.denied}`;
  return event.succeeded ? words.done : words.failed;
}

export const FILE_CHANGE_LABELS = Object.freeze({ added: 'Added', modified: 'Modified', deleted: 'Deleted' });

/** "45 s", "2 min 5 s" or "1 h 3 min". */
export function formatSeconds(seconds) {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return seconds % 60 === 0 ? `${minutes} min` : `${minutes} min ${seconds % 60} s`;
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** The time between two ISO datetimes. */
export function formatDuration(from, to) {
  return formatSeconds(Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000)));
}

/** A run's own page. */
export function runHref(run) {
  return { pathname: '/runs/[executionId]', query: { executionId: run.id } };
}

/** The form of a new run with the given fields filled in: `{ projectId, agentProfileId, taskId, agents }`. */
export function newRunHref({ agents = [], ...ids } = {}) {
  const fields = { ...ids, agents: agentsParam(agents) };
  return {
    pathname: '/runs/new',
    query: Object.fromEntries(Object.entries(fields).filter(([, value]) => typeof value === 'string' && value !== '')),
  };
}

// Characters that change how text looks without being seen: other controls
// than tab and line feed, direction overrides, zero-width and BOM.
// eslint-disable-next-line no-control-regex -- finding control characters is the point
const HIDDEN_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/**
 * Text from the agent or from a file with its hidden characters spelled out
 * ("⟨U+202E⟩"), so that a change cannot look like something else in the
 * review. The carriage return of a CRLF line end is left out.
 */
export function visibleText(text) {
  return text
    .replaceAll(/\r(?=\n|$)/g, '')
    .replaceAll(HIDDEN_CHARACTERS, (char) => `⟨U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);
}
