import { useState } from 'react';

import { describeError, ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { archiveKnowledgeDocument } from '../knowledge-api.js';

import styles from './knowledge-archive-dialog.module.css';

/**
 * Confirms archiving `document` (open while `document` is set). There is no
 * delete and no restore in v1 (contract §8.7, G-06): the dialog says so.
 *
 * - `onArchived(document)` after success, with the archived document.
 * - `ALREADY_ARCHIVED` means the page was out of date: the dialog closes, a
 *   toast says so and `onArchived` runs all the same.
 * - Other failures stay in the dialog.
 */
export function KnowledgeArchiveDialog({ document, onClose, onArchived }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [shownDocument, setShownDocument] = useState(document);

  // A new document to confirm: forget the previous failure.
  if (document !== shownDocument) {
    setShownDocument(document);
    setError(null);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const archived = await archiveKnowledgeDocument(document.id);
      toast.show({ title: 'Document archived', description: archived.title, tone: 'success' });
      onArchived(archived);
    } catch (caught) {
      if (isApiError(caught, 'ALREADY_ARCHIVED')) {
        toast.show({ title: ERROR_CODE_MESSAGES.ALREADY_ARCHIVED });
        onArchived(document);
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
      open={document !== null}
      title={document ? `Archive “${document.title}”?` : ''}
      description="The document leaves every knowledge list. Archived documents cannot be restored or edited in this version."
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
