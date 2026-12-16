import Link from 'next/link';

import { Badge } from '../../../components/badge/badge.js';
import { Button } from '../../../components/button/button.js';
import { formatDate, formatDateTime } from '../../projects/format.js';
import { categoryLabel, documentHref, documentListHref, scopeLabel } from '../knowledge-display.js';

import styles from './knowledge-table.module.css';

const VISIBLE_TAGS = 3;

/**
 * One page of knowledge documents. The title opens the document page;
 * Archive asks first (`onArchive`). `projectsById` adds the Scope column
 * (the Knowledge Hub); without it the column is left out (a project's tab).
 */
export function KnowledgeTable({ documents, projectsById, onArchive }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Knowledge documents</caption>
        <thead>
          <tr>
            <th scope="col">Title</th>
            {projectsById ? <th scope="col">Scope</th> : null}
            <th scope="col">Category</th>
            <th scope="col">Updated</th>
            <th scope="col">
              <span className={styles.visuallyHidden}>Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((document) => (
            <tr key={document.id}>
              <th scope="row" className={styles.titleCell}>
                <Link href={documentHref(document)} className={styles.title}>
                  {document.title}
                </Link>
                <Tags items={document.tags} />
              </th>
              {projectsById ? (
                <td>
                  <ScopeCell document={document} project={projectsById.get(document.projectId)} />
                </td>
              ) : null}
              <td>
                <Badge>{categoryLabel(document.category)}</Badge>
              </td>
              <td className={styles.date}>
                <time dateTime={document.updatedAt} title={formatDateTime(document.updatedAt)}>
                  {formatDate(document.updatedAt)}
                </time>
              </td>
              <td className={styles.actions}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Archive “${document.title}”`}
                  onClick={() => onArchive(document)}
                >
                  Archive
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScopeCell({ document, project }) {
  const label = scopeLabel(document, project);
  if (document.projectId === null || !project) return <span className={styles.muted}>{label}</span>;
  return <Link href={documentListHref(document)}>{label}</Link>;
}

function Tags({ items }) {
  if (items.length === 0) return null;
  const hidden = items.length - VISIBLE_TAGS;
  return (
    <ul className={styles.tags} aria-label="Tags">
      {items.slice(0, VISIBLE_TAGS).map((item) => (
        <li key={item}>
          <Badge>{item}</Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge title={items.slice(VISIBLE_TAGS).join(', ')}>+{hidden}</Badge>
        </li>
      ) : null}
    </ul>
  );
}
