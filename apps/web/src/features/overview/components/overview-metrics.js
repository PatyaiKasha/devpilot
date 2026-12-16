import Link from 'next/link';

import { ACTIVE_PROJECTS_HREF, OPEN_TASKS_HREF, tasksWithStatusHref } from '../overview-links.js';

import styles from './overview.module.css';

/** The headline counts (contract §8.8); each opens the list it counts. */
export function OverviewMetrics({ metrics }) {
  const items = [
    { label: 'Active projects', value: metrics.activeProjectCount, href: ACTIVE_PROJECTS_HREF },
    { label: 'Open tasks', value: metrics.openTaskCount, href: OPEN_TASKS_HREF },
    { label: 'Completed tasks', value: metrics.completedTaskCount, href: tasksWithStatusHref('done') },
  ];
  return (
    <ul className={styles.metrics} aria-label="Metrics">
      {items.map((item) => (
        <li key={item.label}>
          <Link href={item.href} className={styles.metric} aria-label={`${item.label}: ${item.value}`}>
            <span className={styles.metricValue}>{item.value}</span>
            <span className={styles.metricLabel}>{item.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
