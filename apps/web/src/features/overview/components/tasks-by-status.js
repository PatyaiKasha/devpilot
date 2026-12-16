import Link from 'next/link';

import { TaskStatus } from '../../tasks/components/task-status.js';
import { statusDisplay } from '../../tasks/task-display.js';
import { tasksWithStatusHref } from '../overview-links.js';

import styles from './overview.module.css';

/** Non-archived tasks per status, all five in contract order (G-13); each opens the filtered Tasks list. */
export function TasksByStatus({ items }) {
  return (
    <ul className={styles.statusList} aria-label="Tasks by status">
      {items.map(({ status, count }) => (
        <li key={status}>
          <Link
            href={tasksWithStatusHref(status)}
            className={styles.statusRow}
            aria-label={`${statusDisplay(status).label}: ${count}`}
          >
            <TaskStatus status={status} />
            <span className={styles.statusCount}>{count}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
