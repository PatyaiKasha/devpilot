import { Button } from '../../../components/button/button.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { ENABLED_FILTER_OPTIONS } from '../agent-profile-display.js';
import { SORT_OPTIONS } from '../agent-profile-list-query.js';

import styles from './agent-profile-list-toolbar.module.css';

/**
 * Search, filters and sort of the Agent Profiles list. `onChange(changes)`
 * gets the changed list parameters; `onClear()` clears every filter. The
 * role filter is an exact, case-sensitive match (G-20), so it searches when
 * the whole role is typed.
 */
export function AgentProfileListToolbar({ params, onChange, onClear, filtered }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search profiles"
        placeholder="Name, description or instructions"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      <SearchInput
        label="Role"
        placeholder="Exact role, e.g. reviewer"
        className={styles.filter}
        value={params.role}
        onSearch={(role) => onChange({ role })}
      />
      <Select
        label="State"
        className={styles.filter}
        placeholder="Enabled and disabled"
        options={ENABLED_FILTER_OPTIONS}
        value={params.isEnabled === undefined ? '' : String(params.isEnabled)}
        onChange={(event) => {
          const { value } = event.target;
          onChange({ isEnabled: value === '' ? undefined : value === 'true' });
        }}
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
      {filtered ? (
        <Button variant="ghost" className={styles.clear} onClick={onClear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
