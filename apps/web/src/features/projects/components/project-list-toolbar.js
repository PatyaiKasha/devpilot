import { Select } from '../../../components/form/select.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { SORT_OPTIONS, STATUS_OPTIONS } from '../project-list-query.js';

import styles from './project-list-toolbar.module.css';

/**
 * Search, status filter and sort of the Projects list.
 * `onChange(changes)` gets the changed list parameters.
 */
export function ProjectListToolbar({ params, onChange }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search projects"
        placeholder="Name or description"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      <Select
        label="Status"
        className={styles.filter}
        options={STATUS_OPTIONS}
        value={params.status}
        onChange={(event) => onChange({ status: event.target.value })}
      />
      <Select
        label="Sort by"
        className={styles.filter}
        options={SORT_OPTIONS}
        value={`${params.sortBy}:${params.sortOrder}`}
        onChange={(event) => {
          const [sortBy, sortOrder] = event.target.value.split(':');
          onChange({ sortBy, sortOrder });
        }}
      />
    </div>
  );
}
