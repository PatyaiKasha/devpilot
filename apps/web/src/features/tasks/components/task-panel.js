import { searchResultUrl } from '@devpilot/contracts';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { flushSync } from 'react-dom';

import { Dialog } from '../../../components/dialog/dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { formatDateTime } from '../../projects/format.js';
import { newRunHref } from '../../runs/run-display.js';
import { changedFields, emptyTaskFormValues, taskToFormValues } from '../task-form-values.js';
import { createTask, updateTask } from '../tasks-api.js';

import { JiraImportNotice, JiraLink } from './jira-import-notice.js';
import { RepeatedImportDialog } from './repeated-import-dialog.js';
import { TaskForm } from './task-form.js';
import styles from './task-panel.module.css';
import { TaskStatus } from './task-status.js';

function initialValuesOf({ mode, task, projectId, jiraImport }) {
  if (mode === 'edit') return taskToFormValues(task);
  return jiraImport ? taskToFormValues({ ...jiraImport.task, projectId }) : emptyTaskFormValues({ projectId });
}

/**
 * The side panel that creates a task or edits one (contract §8.2).
 *
 * - `panel`: `null` (closed), `{ mode: 'create', projectId, jiraImport }`
 *   (the project preselected, or null; the values of a Jira issue, if any) or `{ mode: 'edit', task }`.
 * - `onSaved(task)` gets the task the API returned; the panel then closes.
 *   Failures stay in the panel (a toast behind a modal is inert).
 * - `onDelete(task)` asks whether to delete the task being edited; the panel stays open behind the question.
 * - An import whose issue already has a task asks before it is saved (D-024).
 */
export function TaskPanel({ panel, projects, onClose, onSaved, onDelete }) {
  const router = useRouter();
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const editing = panel?.mode === 'edit';
  const jiraImport = panel?.jiraImport ?? null;
  const existingTask = jiraImport?.existingTask ?? null;
  // Saves the form once the owner agrees to a second task; null while nothing is asked.
  const [saveAnother, setSaveAnother] = useState(null);

  async function submit(input) {
    const changes = editing ? changedFields(panel.task, input) : null;
    // Only the spelling changed (e.g. spaces around a comma): nothing to save.
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const saved = editing ? await updateTask(panel.task.id, changes) : await createTask({ ...input, jiraUrl: jiraImport?.task.jiraUrl ?? null });
    toast.show({ title: editing ? 'Task saved' : 'Task created', description: saved.title, tone: 'success' });
    onSaved(saved);
  }

  function confirmSubmit(save) {
    if (existingTask) setSaveAnother(() => save);
    else save();
  }

  /** Closes the question before `action`, so that the form gets the focus back first. */
  function answer(action) {
    flushSync(() => setSaveAnother(null));
    action();
  }

  const close = () => confirmLeave(onClose);

  return (
    <>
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
                {panel.task.jiraUrl ? (
                  <>
                    <dt>Jira</dt>
                    <dd className={styles.links}>
                      <JiraLink url={panel.task.jiraUrl} />
                    </dd>
                  </>
                ) : null}
                <dt>Agent runs</dt>
                <dd className={styles.links}>
                  <Link href={newRunHref({ projectId: panel.task.projectId, taskId: panel.task.id })}>New run</Link>
                  <Link href={{ pathname: '/runs', query: { taskId: panel.task.id } }}>Runs for this task</Link>
                </dd>
              </dl>
            ) : null}
            {jiraImport ? <JiraImportNotice jiraImport={jiraImport} /> : null}
            <TaskForm
              key={editing ? panel.task.id : 'create'}
              initialValues={initialValuesOf(panel)}
              projects={projects}
              submitLabel={editing ? 'Save changes' : 'Create task'}
              requireChanges={editing}
              confirmSubmit={confirmSubmit}
              onSubmit={submit}
              onCancel={close}
              onDelete={editing ? () => onDelete(panel.task) : undefined}
            />
          </>
        ) : null}
      </Dialog>
      <RepeatedImportDialog
        open={saveAnother !== null}
        existingTask={existingTask}
        // Like the link above the form: unsaved changes are asked about.
        onOpenExisting={() => answer(() => router.push(searchResultUrl('tasks', existingTask.id)))}
        onCreate={() => answer(saveAnother)}
        onCancel={() => setSaveAnother(null)}
      />
    </>
  );
}
