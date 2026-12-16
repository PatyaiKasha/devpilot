import { useState } from 'react';

import { describeError, ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { archiveProject, restoreProject } from '../projects-api.js';

import styles from './project-lifecycle-action.module.css';

const ACTIONS = {
  archive: {
    button: 'Archive project',
    buttonVariant: 'danger',
    title: (name) => `Archive “${name}”?`,
    description:
      'The project leaves the default project list and cannot be edited until it is restored. Its tasks and documents are kept.',
    confirm: 'Archive',
    tone: 'danger',
    done: 'Project archived',
    run: archiveProject,
    staleCode: 'ALREADY_ARCHIVED',
  },
  restore: {
    button: 'Restore project',
    buttonVariant: 'secondary',
    title: (name) => `Restore “${name}”?`,
    description: 'The project returns to the active project list and can be edited again.',
    confirm: 'Restore',
    tone: 'default',
    done: 'Project restored',
    run: restoreProject,
    staleCode: 'NOT_ARCHIVED',
  },
};

/**
 * Archive (active project) or Restore (archived project) behind a
 * confirmation dialog (contract §8.1).
 *
 * - `onChange(project)` gets the project the API returned.
 * - `ALREADY_ARCHIVED` / `NOT_ARCHIVED` mean the page was out of date: the
 *   dialog closes, a toast says so and `onStale()` reloads the project.
 * - Other failures stay in the dialog (a toast behind a modal is inert).
 */
export function ProjectLifecycleAction({ project, onChange, onStale, size }) {
  const action = ACTIONS[project.status === 'archived' ? 'restore' : 'archive'];
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  function openDialog() {
    setError(null);
    setOpen(true);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const updated = await action.run(project.id);
      setOpen(false);
      toast.show({ title: action.done, description: updated.name, tone: 'success' });
      onChange(updated);
    } catch (caught) {
      if (isApiError(caught, action.staleCode)) {
        setOpen(false);
        toast.show({ title: ERROR_CODE_MESSAGES[action.staleCode], description: 'The page has been refreshed.' });
        onStale();
      } else {
        setError(caught);
      }
    } finally {
      setPending(false);
    }
  }

  const failure = error ? describeError(error) : null;

  return (
    <>
      <Button variant={action.buttonVariant} size={size} onClick={openDialog}>
        {action.button}
      </Button>
      <ConfirmationDialog
        open={open}
        title={action.title(project.name)}
        description={action.description}
        confirmLabel={action.confirm}
        tone={action.tone}
        pending={pending}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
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
    </>
  );
}
