import Link from 'next/link';

import { Badge } from '../../../components/badge/badge.js';
import { Button } from '../../../components/button/button.js';
import { classNames } from '../../../components/class-names.js';
import { Select } from '../../../components/form/select.js';
import { formatDate, formatDateTime } from '../../projects/format.js';
import { formatDueDate, isClosedStatus, isOverdue, TASK_PRIORITY_OPTIONS, TASK_STATUS_OPTIONS } from '../task-display.js';

import styles from './task-table.module.css';

const VISIBLE_LABELS = 3;

/**
 * One page of tasks. Status and priority change in place (`onStatusChange`,
 * `onPriorityChange`); the title opens the task (`onOpen`); Archive and
 * Delete ask first (`onArchive`, `onDelete`). `projectsById` adds the Project column (the global
 * list); without it the column is left out (a project's tab). `pendingIds`
 * holds the tasks whose change is being saved.
 */
export function TaskTable({ tasks, projectsById, pendingIds, onOpen, onStatusChange, onPriorityChange, onArchive, onDelete }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Tasks</caption>
        <thead>
          <tr>
            <th scope="col">Title</th>
            {projectsById ? <th scope="col">Project</th> : null}
            <th scope="col">Status</th>
            <th scope="col">Priority</th>
            <th scope="col">Due</th>
            <th scope="col">Updated</th>
            <th scope="col">
              <span className={styles.visuallyHidden}>Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const pending = pendingIds.has(task.id);
            return (
              <tr key={task.id} className={classNames(isClosedStatus(task.status) && styles.closed)}>
                <th scope="row" className={styles.titleCell}>
                  <button type="button" className={styles.title} onClick={() => onOpen(task)}>
                    {task.title}
                  </button>
                  {task.description ? <p className={styles.description}>{task.description}</p> : null}
                  <Labels items={task.labels} />
                </th>
                {projectsById ? (
                  <td>
                    <ProjectCell projectId={task.projectId} project={projectsById.get(task.projectId)} />
                  </td>
                ) : null}
                <td>
                  <Select
                    label={`Status of “${task.title}”`}
                    hideLabel
                    className={styles.inlineSelect}
                    options={TASK_STATUS_OPTIONS}
                    value={task.status}
                    disabled={pending}
                    onChange={(event) => onStatusChange(task, event.target.value)}
                  />
                </td>
                <td>
                  <Select
                    label={`Priority of “${task.title}”`}
                    hideLabel
                    className={styles.inlineSelect}
                    options={TASK_PRIORITY_OPTIONS}
                    value={task.priority}
                    disabled={pending}
                    onChange={(event) => onPriorityChange(task, event.target.value)}
                  />
                </td>
                <td className={styles.date}>
                  <DueDate task={task} />
                </td>
                <td className={styles.date}>
                  <time dateTime={task.updatedAt} title={formatDateTime(task.updatedAt)}>
                    {formatDate(task.updatedAt)}
                  </time>
                </td>
                <td className={styles.actions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={`Archive “${task.title}”`}
                    onClick={() => onArchive(task)}
                  >
                    Archive
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={`Delete “${task.title}”`}
                    onClick={() => onDelete(task)}
                  >
                    Delete
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ProjectCell({ projectId, project }) {
  if (projectId === null) return <span className={styles.muted}>No project</span>;
  if (!project) return <span className={styles.muted}>Unknown project</span>;
  return (
    <Link href={{ pathname: '/projects/[projectId]/tasks', query: { projectId } }}>
      {project.status === 'archived' ? `${project.name} (archived)` : project.name}
    </Link>
  );
}

function DueDate({ task }) {
  if (task.dueDate === null) return <span className={styles.muted}>—</span>;
  const overdue = isOverdue(task);
  return (
    <span className={classNames(overdue && styles.overdue)}>
      <time dateTime={task.dueDate}>{formatDueDate(task.dueDate)}</time>
      {overdue ? <span className={styles.overdueLabel}> · Overdue</span> : null}
    </span>
  );
}

function Labels({ items }) {
  if (items.length === 0) return null;
  const hidden = items.length - VISIBLE_LABELS;
  return (
    <ul className={styles.labels} aria-label="Labels">
      {items.slice(0, VISIBLE_LABELS).map((item) => (
        <li key={item}>
          <Badge>{item}</Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge title={items.slice(VISIBLE_LABELS).join(', ')}>+{hidden}</Badge>
        </li>
      ) : null}
    </ul>
  );
}
