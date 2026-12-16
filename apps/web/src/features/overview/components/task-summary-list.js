import Link from 'next/link';

import { Badge } from '../../../components/badge/badge.js';
import { classNames } from '../../../components/class-names.js';
import { TaskStatus } from '../../tasks/components/task-status.js';
import { formatDueDate, isClosedStatus, isOverdue, priorityDisplay } from '../../tasks/task-display.js';
import { taskListHref } from '../overview-links.js';

import styles from './overview.module.css';

/**
 * A short read-only list of tasks (Overview, a project's overview tab). Each
 * title leads to the list the task lives in. `projectsById` adds the
 * project's name; a task of an unknown project shows without it. `empty` is
 * shown when there is no task.
 */
export function TaskSummaryList({ tasks, projectsById, empty, label }) {
  if (tasks.length === 0) return <p className={styles.muted}>{empty}</p>;
  return (
    <ul className={styles.list} aria-label={label}>
      {tasks.map((task) => (
        <li key={task.id} className={classNames(styles.item, isClosedStatus(task.status) && styles.closed)}>
          <Link href={taskListHref(task)} className={styles.itemTitle}>
            {task.title}
          </Link>
          <div className={styles.itemMeta}>
            {projectsById ? <TaskProject task={task} projectsById={projectsById} /> : null}
            <TaskStatus status={task.status} />
            <Badge tone={priorityDisplay(task.priority).tone}>{priorityDisplay(task.priority).label}</Badge>
            {task.dueDate ? <DueDate task={task} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function TaskProject({ task, projectsById }) {
  if (task.projectId === null) return <span className={styles.itemContext}>No project</span>;
  const project = projectsById.get(task.projectId);
  return project ? <span className={styles.itemContext}>{project.name}</span> : null;
}

function DueDate({ task }) {
  const overdue = isOverdue(task);
  return (
    <span className={classNames(styles.due, overdue && styles.overdue)}>
      {overdue ? 'Overdue · ' : 'Due '}
      <time dateTime={task.dueDate}>{formatDueDate(task.dueDate)}</time>
    </span>
  );
}
