import { Badge } from '../../../components/badge/badge.js';
import { StatusIndicator } from '../../../components/badge/status-indicator.js';
import { Button } from '../../../components/button/button.js';
import { classNames } from '../../../components/class-names.js';
import { formatDate, formatDateTime } from '../../projects/format.js';
import { categoryLabel, displayUrl, enabledDisplay } from '../ai-tool-display.js';

import styles from './ai-tool-table.module.css';

/**
 * One page of AI tools. The name opens the tool (`onOpen`); Enable / Disable
 * flips its registry state in place (`onToggleEnabled`). `pendingIds` holds
 * the tools whose change is being saved. The website is a plain link to the
 * tool's own site: nothing here suggests that DevPilot is connected to it.
 */
export function AiToolTable({ tools, pendingIds, onOpen, onToggleEnabled }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>AI tools</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Category</th>
            <th scope="col">Website</th>
            <th scope="col">State</th>
            <th scope="col">Updated</th>
            <th scope="col">
              <span className={styles.visuallyHidden}>Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tools.map((tool) => {
            const pending = pendingIds.has(tool.id);
            const state = enabledDisplay(tool.isEnabled);
            return (
              <tr key={tool.id} className={classNames(!tool.isEnabled && styles.disabled)}>
                <th scope="row" className={styles.nameCell}>
                  <button type="button" className={styles.name} onClick={() => onOpen(tool)}>
                    {tool.name}
                  </button>
                  {tool.description ? <p className={styles.description}>{tool.description}</p> : null}
                </th>
                <td>
                  <Badge>{categoryLabel(tool.category)}</Badge>
                </td>
                <td className={styles.website}>
                  {tool.websiteUrl ? (
                    <a href={tool.websiteUrl} target="_blank" rel="noopener noreferrer">
                      {displayUrl(tool.websiteUrl)}{' '}
                      <span className={styles.visuallyHidden}>(opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className={styles.muted}>—</span>
                  )}
                </td>
                <td className={styles.state}>
                  <StatusIndicator tone={state.tone} label={state.label} />
                </td>
                <td className={styles.date}>
                  <time dateTime={tool.updatedAt} title={formatDateTime(tool.updatedAt)}>
                    {formatDate(tool.updatedAt)}
                  </time>
                </td>
                <td className={styles.actions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={pending}
                    aria-label={`${tool.isEnabled ? 'Disable' : 'Enable'} “${tool.name}”`}
                    onClick={() => onToggleEnabled(tool)}
                  >
                    {tool.isEnabled ? 'Disable' : 'Enable'}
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
