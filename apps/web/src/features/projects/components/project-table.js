import Link from 'next/link';

import { Badge } from '../../../components/badge/badge.js';
import { formatDate, formatDateTime } from '../format.js';

import { ProjectStatus } from './project-status.js';
import styles from './project-table.module.css';

const VISIBLE_TECH = 3;

/** One page of projects: name and description, status, tech stack, last update. */
export function ProjectTable({ projects }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Projects</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Status</th>
            <th scope="col">Tech stack</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((project) => (
            <tr key={project.id}>
              <th scope="row" className={styles.nameCell}>
                <Link
                  href={{ pathname: '/projects/[projectId]', query: { projectId: project.id } }}
                  className={styles.name}
                >
                  {project.name}
                </Link>
                {project.description ? <p className={styles.description}>{project.description}</p> : null}
              </th>
              <td>
                <ProjectStatus status={project.status} />
              </td>
              <td>
                <TechStack items={project.techStack} />
              </td>
              <td className={styles.updated}>
                <time dateTime={project.updatedAt} title={formatDateTime(project.updatedAt)}>
                  {formatDate(project.updatedAt)}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TechStack({ items }) {
  if (items.length === 0) return <span className={styles.muted}>—</span>;
  const hidden = items.length - VISIBLE_TECH;
  return (
    <ul className={styles.tags}>
      {items.slice(0, VISIBLE_TECH).map((item) => (
        <li key={item}>
          <Badge>{item}</Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge title={items.slice(VISIBLE_TECH).join(', ')}>+{hidden}</Badge>
        </li>
      ) : null}
    </ul>
  );
}
