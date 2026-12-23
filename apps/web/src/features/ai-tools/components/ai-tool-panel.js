import { Dialog } from '../../../components/dialog/dialog.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { formatDateTime } from '../../projects/format.js';
import { aiToolToFormValues, changedFields, emptyAiToolFormValues } from '../ai-tool-form-values.js';
import { createAiTool, updateAiTool } from '../ai-tools-api.js';

import { AiToolForm } from './ai-tool-form.js';
import styles from './ai-tool-panel.module.css';

/**
 * The side panel that adds an AI tool or edits one (contract §8.3).
 *
 * - `panel`: `null` (closed), `{ mode: 'create' }` or `{ mode: 'edit', tool }`.
 * - `onSaved(tool)` gets the tool the API returned; the panel then closes.
 *   Failures stay in the panel (a toast behind a modal is inert).
 */
export function AiToolPanel({ panel, onClose, onSaved }) {
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const editing = panel?.mode === 'edit';

  async function submit(input) {
    const changes = editing ? changedFields(panel.tool, input) : null;
    // Only the spelling changed (e.g. surrounding spaces): nothing to save.
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const saved = editing ? await updateAiTool(panel.tool.id, changes) : await createAiTool(input);
    toast.show({ title: editing ? 'Tool saved' : 'Tool added', description: saved.name, tone: 'success' });
    onSaved(saved);
  }

  const close = () => confirmLeave(onClose);

  return (
    <Dialog open={panel !== null} onClose={close} title={editing ? 'Edit tool' : 'New tool'} placement="side">
      {panel ? (
        <>
          {editing ? (
            <dl className={styles.meta}>
              <dt>Created</dt>
              <dd>
                <time dateTime={panel.tool.createdAt}>{formatDateTime(panel.tool.createdAt)}</time>
              </dd>
              <dt>Updated</dt>
              <dd>
                <time dateTime={panel.tool.updatedAt}>{formatDateTime(panel.tool.updatedAt)}</time>
              </dd>
            </dl>
          ) : null}
          <AiToolForm
            key={editing ? panel.tool.id : 'create'}
            initialValues={editing ? aiToolToFormValues(panel.tool) : emptyAiToolFormValues()}
            submitLabel={editing ? 'Save changes' : 'Add tool'}
            requireChanges={editing}
            onSubmit={submit}
            onCancel={close}
          />
        </>
      ) : null}
    </Dialog>
  );
}
