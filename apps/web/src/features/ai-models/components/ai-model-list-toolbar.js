import { Button } from '../../../components/button/button.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { SORT_OPTIONS } from '../ai-model-list-query.js';

import styles from './catalog.module.css';

const ANY = '';

/** Provider filter choices; a provider ID from the URL that is not loaded stays selectable. */
function providerOptions(providers, selected) {
  const unknown = selected !== undefined && !providers.some((provider) => provider.id === selected);
  return [
    { value: ANY, label: 'All providers' },
    ...providers.map((provider) => ({ value: provider.id, label: provider.name })),
    ...(unknown ? [{ value: selected, label: 'Selected provider' }] : []),
  ];
}

/**
 * Search, filters and sort of the AI Models list. `onChange(changes)` gets
 * the changed list parameters; `onClear()` clears every filter.
 */
export function AiModelListToolbar({ params, providers, onChange, onClear, filtered }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search models"
        placeholder="Name, key or description"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      <Select
        label="Provider"
        className={styles.filter}
        options={providerOptions(providers, params.providerId)}
        value={params.providerId ?? ANY}
        onChange={(event) => onChange({ providerId: event.target.value || undefined })}
      />
      <Select
        label="Preferred"
        className={styles.filter}
        options={[
          { value: ANY, label: 'All models' },
          { value: 'true', label: 'Preferred only' },
          { value: 'false', label: 'Not preferred' },
        ]}
        value={params.isPreferred === undefined ? ANY : String(params.isPreferred)}
        onChange={(event) => {
          const { value } = event.target;
          onChange({ isPreferred: value === ANY ? undefined : value === 'true' });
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
        <Button variant="ghost" onClick={onClear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
