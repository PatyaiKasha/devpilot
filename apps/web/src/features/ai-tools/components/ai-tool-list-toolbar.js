import { Button } from '../../../components/button/button.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { AI_TOOL_CATEGORY_OPTIONS, ENABLED_FILTER_OPTIONS } from '../ai-tool-display.js';
import { SORT_OPTIONS } from '../ai-tool-list-query.js';

import styles from './ai-tool-list-toolbar.module.css';

/**
 * Search, filters and sort of the AI Tools list. `onChange(changes)` gets the
 * changed list parameters; `onClear()` clears every filter.
 */
export function AiToolListToolbar({ params, onChange, onClear, filtered }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search tools"
        placeholder="Name or description"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      <Select
        label="Category"
        className={styles.filter}
        placeholder="Any category"
        options={AI_TOOL_CATEGORY_OPTIONS}
        value={params.category ?? ''}
        onChange={(event) => onChange({ category: event.target.value || undefined })}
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
