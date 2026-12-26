import { Button } from '../../../components/button/button.js';
import { Dialog } from '../../../components/dialog/dialog.js';

/**
 * Asks before a second task is created from the same Jira issue (ADR-007,
 * D-024). Focus starts on Cancel, so Enter never creates one by accident.
 */
export function RepeatedImportDialog({ open, existingTask, onOpenExisting, onCreate, onCancel }) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Create another task from this issue?"
      description={existingTask ? `“${existingTask.title}” was already created from the same Jira issue.` : undefined}
      footer={
        <>
          <Button onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button onClick={onOpenExisting}>Open existing task</Button>
          <Button variant="primary" onClick={onCreate}>
            Create another task
          </Button>
        </>
      }
    />
  );
}
