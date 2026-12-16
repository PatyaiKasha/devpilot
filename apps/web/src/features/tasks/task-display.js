// How task statuses, priorities and due dates are shown. The values come
// from the contract enums (contract §6); only the words and tones live here.
import { TASK_PRIORITIES, TASK_STATUSES } from '@devpilot/contracts';

const STATUS_DISPLAY = {
  todo: { label: 'To do', tone: 'neutral' },
  in_progress: { label: 'In progress', tone: 'info' },
  in_review: { label: 'In review', tone: 'accent' },
  done: { label: 'Done', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

const PRIORITY_DISPLAY = {
  low: { label: 'Low', tone: 'neutral' },
  medium: { label: 'Medium', tone: 'info' },
  high: { label: 'High', tone: 'warning' },
  urgent: { label: 'Urgent', tone: 'danger' },
};

/** `[{ value, label }]` in contract order. */
export const TASK_STATUS_OPTIONS = Object.freeze(
  TASK_STATUSES.map((value) => ({ value, label: STATUS_DISPLAY[value].label })),
);

/** `[{ value, label }]`, most urgent first. */
export const TASK_PRIORITY_OPTIONS = Object.freeze(
  TASK_PRIORITIES.toReversed().map((value) => ({ value, label: PRIORITY_DISPLAY[value].label })),
);

export function statusDisplay(status) {
  return STATUS_DISPLAY[status] ?? { label: status, tone: 'neutral' };
}

export function priorityDisplay(priority) {
  return PRIORITY_DISPLAY[priority] ?? { label: priority, tone: 'neutral' };
}

/** Done and cancelled tasks are closed: shown muted in lists, in every view alike. */
export function isClosedStatus(status) {
  return status === 'done' || status === 'cancelled';
}

const DUE_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/**
 * A `YYYY-MM-DD` due date as a local calendar date. `new Date('2026-12-20')`
 * would be UTC midnight and show the day before west of Greenwich.
 */
export function formatDueDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return DUE_DATE.format(new Date(year, month - 1, day));
}

/** Today's local date as `YYYY-MM-DD`. */
export function todayDate(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** An open task whose due date has passed. */
export function isOverdue(task, today = todayDate()) {
  return task.dueDate !== null && task.dueDate < today && !isClosedStatus(task.status);
}
