import { MAX_QUERY_TEXT_LENGTH } from '@devpilot/contracts';
import { useEffect, useEffectEvent, useState } from 'react';

import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { SORT_OPTIONS, STATUS_OPTIONS } from '../project-list-query.js';

import styles from './project-list-toolbar.module.css';

export const SEARCH_DEBOUNCE_MS = 300;

const normalize = (text) => text.trim() || undefined;

/**
 * Search, status filter and sort of the Projects list. The search applies
 * `SEARCH_DEBOUNCE_MS` after the last keystroke, or at once on Enter.
 * `onChange(changes)` gets the changed list parameters.
 */
export function ProjectListToolbar({ params, onChange }) {
  const [text, setText] = useState(params.q ?? '');
  const [syncedQ, setSyncedQ] = useState(params.q);

  // The URL changed from outside (back button, "Clear filters"): show its
  // search text, unless it is what the user is typing, trimmed.
  if (params.q !== syncedQ) {
    setSyncedQ(params.q);
    if (normalize(text) !== params.q) setText(params.q ?? '');
  }

  function search(value) {
    if (normalize(value) !== params.q) onChange({ q: normalize(value) });
  }

  const searchAfterTyping = useEffectEvent(search);

  useEffect(() => {
    const timer = setTimeout(() => searchAfterTyping(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  function handleSubmit(event) {
    event.preventDefault();
    search(text);
  }

  return (
    <div className={styles.toolbar}>
      <form role="search" className={styles.search} onSubmit={handleSubmit}>
        <Input
          label="Search projects"
          type="search"
          placeholder="Name or description"
          value={text}
          maxLength={MAX_QUERY_TEXT_LENGTH}
          onChange={(event) => setText(event.target.value)}
        />
      </form>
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
