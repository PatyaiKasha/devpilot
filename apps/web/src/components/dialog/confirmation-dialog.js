import { Button } from '../button/button.js';

import { Dialog } from './dialog.js';

/**
 * Asks the user to confirm an action, e.g. archiving a project.
 *
 * - `tone="danger"` styles the confirm button as destructive.
 * - Focus starts on Cancel, so Enter never confirms by accident.
 * - `pending` shows progress on the confirm button and blocks closing
 *   until the action settles.
 */
export function ConfirmationDialog({
  open,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  pending = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      size="sm"
      dismissible={!pending}
      footer={
        <>
          <Button onClick={onCancel} disabled={pending} data-autofocus>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
