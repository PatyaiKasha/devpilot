import Link from 'next/link';

import { formatDateTime } from '../../projects/format.js';
import { projectHref } from '../overview-links.js';

import styles from './overview.module.css';

/** The most recently updated active projects (contract §8.8). */
export function RecentProjects({ projects }) {
  if (projects.length === 0) return <p className={styles.muted}>No active projects.</p>;
  return (
    <ul className={styles.list} aria-label="Recent projects">
      {projects.map((project) => (
        <li key={project.id} className={styles.item}>
          <Link href={projectHref(project)} className={styles.itemTitle}>
            {project.name}
          </Link>
          {project.description ? <span className={styles.itemContext}>{project.description}</span> : null}
          <span className={styles.due}>
            Updated <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
          </span>
        </li>
      ))}
    </ul>
  );
}
