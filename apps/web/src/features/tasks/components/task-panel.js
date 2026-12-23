import Link from 'next/link';

import { Dialog } from '../../../components/dialog/dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { formatDateTime } from '../../projects/format.js';
import { newRunHref } from '../../runs/run-display.js';
import { changedFields, emptyTaskFormValues, taskToFormValues } from '../task-form-values.js';
import { createTask, updateTask } from '../tasks-api.js';

import { TaskForm } from './task-form.js';
import styles from './task-panel.module.css';
import { TaskStatus } from './task-status.js';

/**
 * The side panel that creates a task or edits one (contract §8.2).
 *
 * - `panel`: `null` (closed), `{ mode: 'create', projectId }` (the project
 *   preselected, or null) or `{ mode: 'edit', task }`.
 * - `onSaved(task)` gets the task the API returned; the panel then closes.
 *   Failures stay in the panel (a toast behind a modal is inert).
 */
export function TaskPanel({ panel, projects, onClose, onSaved }) {
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const editing = panel?.mode === 'edit';

  async function submit(input) {
    const changes = editing ? changedFields(panel.task, input) : null;
    // Only the spelling changed (e.g. spaces around a comma): nothing to save.
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const saved = editing ? await updateTask(panel.task.id, changes) : await createTask(input);
    toast.show({ title: editing ? 'Task saved' : 'Task created', description: saved.title, tone: 'success' });
    onSaved(saved);
  }

  const close = () => confirmLeave(onClose);

  return (
    <Dialog open={panel !== null} onClose={close} title={editing ? 'Edit task' : 'New task'} placement="side">
      {panel ? (
        <>
          {editing ? (
            <dl className={styles.meta}>
              <dt>Status</dt>
              <dd>
                <TaskStatus status={panel.task.status} />
              </dd>
              <dt>Created</dt>
              <dd>
                <time dateTime={panel.task.createdAt}>{formatDateTime(panel.task.createdAt)}</time>
              </dd>
              <dt>Updated</dt>
              <dd>
                <time dateTime={panel.task.updatedAt}>{formatDateTime(panel.task.updatedAt)}</time>
              </dd>
              <dt>Agent runs</dt>
              <dd className={styles.links}>
                <Link href={newRunHref({ projectId: panel.task.projectId, taskId: panel.task.id })}>New run</Link>
                <Link href={{ pathname: '/runs', query: { taskId: panel.task.id } }}>Runs for this task</Link>
              </dd>
            </dl>
          ) : null}
          <TaskForm
            key={editing ? panel.task.id : 'create'}
            initialValues={editing ? taskToFormValues(panel.task) : emptyTaskFormValues({ projectId: panel.projectId })}
            projects={projects}
            submitLabel={editing ? 'Save changes' : 'Create task'}
            requireChanges={editing}
            onSubmit={submit}
            onCancel={close}
          />
        </>
      ) : null}
    </Dialog>
  );
}
