import { Button } from '../../../components/button/button.js';
import { Select } from '../../../components/form/select.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useProjectChoices } from '../../projects/use-project-choices.js';
import { getTask } from '../../tasks/tasks-api.js';
import { RUN_STATUS_OPTIONS } from '../run-display.js';
import { SORT_OPTIONS } from '../run-list-query.js';
import { useProfileChoices } from '../use-profile-choices.js';

import styles from './run-list-toolbar.module.css';

/** `[{ value, label }]` by name; the current value stays listed while the names load, or if it is unknown. */
function filterOptions(items, current, suffix) {
  const options = items.map((item) => ({ value: item.id, label: `${item.name}${suffix(item)}` }));
  if (current !== undefined && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: 'Selected in the address' });
  }
  return options;
}

/**
 * Filters and sort of the Runs list. `onChange(changes)` gets the changed
 * list parameters; `onClear()` clears every filter. The task filter has no
 * control of its own: it comes with a link from the task.
 */
export function RunListToolbar({ params, onChange, onClear, onRefresh, filtered }) {
  const { projects } = useProjectChoices();
  const { profiles } = useProfileChoices();

  return (
    <div className={styles.toolbar}>
      <Select
        label="Project"
        className={styles.filter}
        placeholder="Any project"
        options={filterOptions(projects, params.projectId, (project) => (project.status === 'archived' ? ' (archived)' : ''))}
        value={params.projectId ?? ''}
        onChange={(event) => onChange({ projectId: event.target.value || undefined })}
      />
      <Select
        label="Agent profile"
        className={styles.filter}
        placeholder="Any profile"
        options={filterOptions(profiles, params.agentProfileId, (profile) => (profile.isEnabled ? '' : ' (disabled)'))}
        value={params.agentProfileId ?? ''}
        onChange={(event) => onChange({ agentProfileId: event.target.value || undefined })}
      />
      <Select
        label="Status"
        className={styles.filter}
        placeholder="Any status"
        options={RUN_STATUS_OPTIONS}
        value={params.status ?? ''}
        onChange={(event) => onChange({ status: event.target.value || undefined })}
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
      <Button className={styles.clear} onClick={onRefresh}>
        Refresh
      </Button>
      {filtered ? (
        <Button variant="ghost" className={styles.clear} onClick={onClear}>
          Clear filters
        </Button>
      ) : null}
      {params.taskId === undefined ? null : <TaskFilter taskId={params.taskId} />}
    </div>
  );
}

function TaskFilter({ taskId }) {
  const task = useApiResource(taskId, (signal) => getTask(taskId, { signal }));
  return (
    <p className={styles.task}>
      {task.status === 'success' ? `Only runs for the task “${task.data.title}”.` : 'Only runs for one task.'}
    </p>
  );
}
