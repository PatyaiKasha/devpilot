import { Button } from '../../../components/button/button.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { KNOWLEDGE_CATEGORY_OPTIONS } from '../knowledge-display.js';
import { SORT_OPTIONS } from '../knowledge-list-query.js';

import styles from './knowledge-list-toolbar.module.css';

const ANY = '';
const GLOBAL = 'null';

/**
 * Scope filter choices: every document, global documents only, then each
 * project by name. A project ID from the URL that is not among `projects`
 * stays selectable, so the control never shows another filter than the list.
 */
function scopeOptions(projects, selected) {
  const unknown = typeof selected === 'string' && !projects.some((project) => project.id === selected);
  return [
    { value: ANY, label: 'All documents' },
    { value: GLOBAL, label: 'Global only' },
    ...projects.map((project) => ({
      value: project.id,
      label: project.status === 'archived' ? `${project.name} (archived)` : project.name,
    })),
    ...(unknown ? [{ value: selected, label: 'Selected project' }] : []),
  ];
}

const scopeValue = (projectId) => (projectId === undefined ? ANY : projectId === null ? GLOBAL : projectId);

/**
 * Search, filters and sort of a Knowledge list. `onChange(changes)` gets the
 * changed list parameters; `onClear()` clears every filter. `projects` shows
 * the scope filter (the Knowledge Hub); a project's tab leaves it out.
 */
export function KnowledgeListToolbar({ params, onChange, onClear, filtered, projects }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search documents"
        placeholder="Title or content"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      {projects ? (
        <Select
          label="Scope"
          className={styles.filter}
          options={scopeOptions(projects, params.projectId)}
          value={scopeValue(params.projectId)}
          onChange={(event) => {
            const { value } = event.target;
            onChange({ projectId: value === ANY ? undefined : value === GLOBAL ? null : value });
          }}
        />
      ) : null}
      <Select
        label="Category"
        className={styles.filter}
        placeholder="Any category"
        options={KNOWLEDGE_CATEGORY_OPTIONS}
        value={params.category ?? ''}
        onChange={(event) => onChange({ category: event.target.value || undefined })}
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
