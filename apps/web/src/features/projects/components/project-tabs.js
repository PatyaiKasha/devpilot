import Link from 'next/link';

import { classNames } from '../../../components/class-names.js';

import styles from './project-tabs.module.css';

// Project workspace sections in the MVP (Blueprint §6.3). Agents, Sessions,
// Workflows and Git are later modules and are not shown.
const TABS = [
  { label: 'Overview', pathname: '/projects/[projectId]' },
  { label: 'Tasks', pathname: '/projects/[projectId]/tasks' },
  { label: 'Knowledge', pathname: '/projects/[projectId]/knowledge' },
  { label: 'Settings', pathname: '/projects/[projectId]/settings' },
];

/** Links between the sections of one project; `current` is the page pattern shown. */
export function ProjectTabs({ projectId, current }) {
  return (
    <nav aria-label="Project sections" className={styles.tabs}>
      {TABS.map((tab) => (
        <Link
          key={tab.pathname}
          href={{ pathname: tab.pathname, query: { projectId } }}
          aria-current={tab.pathname === current ? 'page' : undefined}
          className={classNames(styles.tab, tab.pathname === current && styles.current)}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
