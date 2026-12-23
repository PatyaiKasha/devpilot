import Link from 'next/link';

import { formatDateTime } from '../../projects/format.js';
import { formatDuration, runHref } from '../run-display.js';

import { RunStatus } from './run-status.js';
import styles from './run-table.module.css';

/**
 * One page of runs. The date opens the run; the names are the copies the run
 * keeps, so they can differ from the current names (contract §7.8).
 */
export function RunTable({ runs }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Runs</caption>
        <thead>
          <tr>
            <th scope="col">Created</th>
            <th scope="col">Status</th>
            <th scope="col">Project</th>
            <th scope="col">Agent profile</th>
            <th scope="col">Duration</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run.id}>
              <th scope="row" className={styles.date}>
                <Link href={runHref(run)} aria-label={`Run of ${run.agentProfileName} on ${run.projectName}, ${formatDateTime(run.createdAt)}`}>
                  <time dateTime={run.createdAt}>{formatDateTime(run.createdAt)}</time>
                </Link>
              </th>
              <td className={styles.status}>
                <RunStatus run={run} />
              </td>
              <td className={styles.name}>{run.projectName}</td>
              <td className={styles.name}>{run.agentProfileName}</td>
              <td className={styles.status}>
                {run.startedAt && run.finishedAt ? formatDuration(run.startedAt, run.finishedAt) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
