import { Button } from '../../../components/button/button.js';
import { Input } from '../../../components/form/input.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { TASK_PRIORITY_OPTIONS, TASK_STATUS_OPTIONS } from '../task-display.js';
import { SORT_OPTIONS } from '../task-list-query.js';

import styles from './task-list-toolbar.module.css';

const ANY = '';
const GLOBAL = 'null';

/**
 * Project filter choices: any project, global tasks only, then each project
 * by name. A project ID from the URL that is not among `projects` stays
 * selectable, so the control never shows another filter than the list.
 */
function projectOptions(projects, selected) {
  const unknown = typeof selected === 'string' && !projects.some((project) => project.id === selected);
  return [
    { value: ANY, label: 'All projects' },
    { value: GLOBAL, label: 'No project' },
    ...projects.map((project) => ({
      value: project.id,
      label: project.status === 'archived' ? `${project.name} (archived)` : project.name,
    })),
    ...(unknown ? [{ value: selected, label: 'Selected project' }] : []),
  ];
}

const projectValue = (projectId) => (projectId === undefined ? ANY : projectId === null ? GLOBAL : projectId);

/**
 * Search, filters and sort of a Tasks list. `onChange(changes)` gets the
 * changed list parameters; `onClear()` clears every filter. `projects` shows
 * the project filter (the global list); a project's tab leaves it out.
 */
export function TaskListToolbar({ params, onChange, onClear, filtered, projects }) {
  return (
    <div className={styles.toolbar}>
      <SearchInput
        label="Search tasks"
        placeholder="Title or description"
        className={styles.search}
        value={params.q}
        onSearch={(q) => onChange({ q })}
      />
      {projects ? (
        <Select
          label="Project"
          className={styles.filter}
          options={projectOptions(projects, params.projectId)}
          value={projectValue(params.projectId)}
          onChange={(event) => {
            const { value } = event.target;
            onChange({ projectId: value === ANY ? undefined : value === GLOBAL ? null : value });
          }}
        />
      ) : null}
      <Select
        label="Status"
        className={styles.filter}
        placeholder="Any status"
        options={TASK_STATUS_OPTIONS}
        value={params.status ?? ''}
        onChange={(event) => onChange({ status: event.target.value || undefined })}
      />
      <Select
        label="Priority"
        className={styles.filter}
        placeholder="Any priority"
        options={TASK_PRIORITY_OPTIONS}
        value={params.priority ?? ''}
        onChange={(event) => onChange({ priority: event.target.value || undefined })}
      />
      <Input
        label="Due from"
        type="date"
        className={styles.date}
        value={params.dueAfter ?? ''}
        max={params.dueBefore}
        onChange={(event) => onChange({ dueAfter: event.target.value || undefined })}
      />
      <Input
        label="Due until"
        type="date"
        className={styles.date}
        value={params.dueBefore ?? ''}
        min={params.dueAfter}
        onChange={(event) => onChange({ dueBefore: event.target.value || undefined })}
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
