import { useState } from 'react';

import { describeError, ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { archiveTask } from '../tasks-api.js';

import styles from './task-archive-dialog.module.css';

/**
 * Confirms archiving `task` (open while `task` is set). There is no delete
 * and no restore in v1 (contract §8.2, G-06): the dialog says so.
 *
 * - `onArchived(task)` after success, with the archived task.
 * - `ALREADY_ARCHIVED` means the list was out of date: the dialog closes, a
 *   toast says so and `onArchived` refreshes the list all the same.
 * - Other failures stay in the dialog.
 */
export function TaskArchiveDialog({ task, onClose, onArchived }) {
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
      const archived = await archiveTask(task.id);
      toast.show({ title: 'Task archived', description: archived.title, tone: 'success' });
      onArchived(archived);
    } catch (caught) {
      if (isApiError(caught, 'ALREADY_ARCHIVED')) {
        toast.show({ title: ERROR_CODE_MESSAGES.ALREADY_ARCHIVED, description: 'The list has been refreshed.' });
        onArchived(task);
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
      title={task ? `Archive “${task.title}”?` : ''}
      description="The task leaves every task list. Archived tasks cannot be restored or edited in this version."
      confirmLabel="Archive"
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
