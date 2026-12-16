import { Button } from '../button/button.js';
import { classNames } from '../class-names.js';

import styles from './pagination.module.css';

/**
 * Previous / Next controls for a paginated list (contract §4 `meta`).
 * Renders nothing when everything fits on one page. `onPageChange(page)`
 * gets the page to show.
 */
export function Pagination({ page, totalPages, totalItems, onPageChange, label = 'Pagination', className }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className={classNames(styles.pagination, className)}>
      <Button size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        Previous
      </Button>
      <p className={styles.position}>
        Page {page} of {totalPages}
        {totalItems === undefined ? null : <span className={styles.total}> · {totalItems} items</span>}
      </p>
      <Button size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
        Next
      </Button>
    </nav>
  );
}
