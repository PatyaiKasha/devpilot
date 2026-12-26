import { useState } from 'react';

import { describeError, isApiError } from '../../../api/index.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { deleteTask } from '../tasks-api.js';

import styles from './task-delete-dialog.module.css';

/**
 * Confirms deleting `task` for good (open while `task` is set; contract §8.2,
 * D-025). Its runs stay, without the task.
 *
 * - `onDeleted()` after success.
 * - `RESOURCE_NOT_FOUND` means the list was out of date: the dialog closes, a
 *   toast says so and `onDeleted` refreshes the list all the same.
 * - Other failures stay in the dialog, such as an unfinished run (`TASK_IN_USE`).
 */
export function TaskDeleteDialog({ task, onClose, onDeleted }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [shownTask, setShownTask] = useState(task);

  // A new task to confirm: forget the previous failure.
  if (task !== shownTask) {
    setShownTask(task);
    setError(null);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await deleteTask(task.id);
      toast.show({ title: 'Task deleted', description: task.title, tone: 'success' });
      onDeleted();
    } catch (caught) {
      if (isApiError(caught, 'RESOURCE_NOT_FOUND')) {
        toast.show({ title: 'This task was already deleted.', description: 'The list has been refreshed.' });
        onDeleted();
      } else {
        setError(caught);
      }
    } finally {
      setPending(false);
    }
  }

  const failure = error ? describeError(error) : null;

  return (
    <ConfirmationDialog
      open={task !== null}
      title={task ? `Delete “${task.title}”?` : ''}
      description="The task is deleted for good: this cannot be undone. Runs of this task are kept."
      confirmLabel="Delete"
      tone="danger"
      pending={pending}
      onConfirm={confirm}
      onCancel={onClose}
    >
      {failure ? (
        <div role="alert" className={styles.error}>
          <p>{failure.message}</p>
          {failure.requestId ? (
            <p className={styles.requestId}>
              Request ID: <code>{failure.requestId}</code>
            </p>
          ) : null}
        </div>
      ) : null}
    </ConfirmationDialog>
  );
}
