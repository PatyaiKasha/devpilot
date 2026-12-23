import { Button } from '../../../components/button/button.js';
import { Dialog } from '../../../components/dialog/dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Input } from '../../../components/form/input.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { formatDateTime } from '../../projects/format.js';
import { createAiProvider, updateAiProvider } from '../ai-catalog-api.js';
import {
  AI_PROVIDER_FIELDS,
  aiProviderFieldErrors,
  aiProviderToFormValues,
  changedProviderFields,
  emptyAiProviderFormValues,
  validateAiProviderForm,
} from '../ai-provider-form-values.js';
import { useCatalogForm } from '../use-catalog-form.js';

import styles from './catalog-form.module.css';

/**
 * The side panel that adds an AI provider or edits one (contract §8.4).
 *
 * - `panel`: `null` (closed), `{ mode: 'create' }` or `{ mode: 'edit', provider }`.
 * - `onSaved(provider)` gets the provider the API returned; the panel then
 *   closes. Failures stay in the panel.
 */
export function AiProviderPanel({ panel, onClose, onSaved }) {
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const editing = panel?.mode === 'edit';

  async function submit(input) {
    const changes = editing ? changedProviderFields(panel.provider, input) : null;
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const saved = editing ? await updateAiProvider(panel.provider.id, changes) : await createAiProvider(input);
    toast.show({ title: editing ? 'Provider saved' : 'Provider added', description: saved.name, tone: 'success' });
    onSaved(saved);
  }

  const close = () => confirmLeave(onClose);

  return (
    <Dialog open={panel !== null} onClose={close} title={editing ? 'Edit provider' : 'New provider'} placement="side">
      {panel ? (
        <>
          {editing ? (
            <dl className={styles.meta}>
              <dt>Created</dt>
              <dd>
                <time dateTime={panel.provider.createdAt}>{formatDateTime(panel.provider.createdAt)}</time>
              </dd>
              <dt>Updated</dt>
              <dd>
                <time dateTime={panel.provider.updatedAt}>{formatDateTime(panel.provider.updatedAt)}</time>
              </dd>
            </dl>
          ) : null}
          <AiProviderForm
            key={editing ? panel.provider.id : 'create'}
            initialValues={editing ? aiProviderToFormValues(panel.provider) : emptyAiProviderFormValues()}
            submitLabel={editing ? 'Save changes' : 'Add provider'}
            requireChanges={editing}
            onSubmit={submit}
            onCancel={close}
          />
        </>
      ) : null}
    </Dialog>
  );
}

/** Provider details (contract §7.4): catalog data only, no keys or credentials. */
function AiProviderForm({ initialValues, submitLabel, requireChanges, onSubmit, onCancel }) {
  const { formRef, values, errors, submitError, pending, changed, handleChange, handleSubmit } = useCatalogForm({
    initialValues,
    fields: AI_PROVIDER_FIELDS,
    validate: validateAiProviderForm,
    fieldErrors: aiProviderFieldErrors,
    onSubmit,
  });

  const fieldProps = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: handleChange,
    disabled: pending,
  });

  return (
    <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
      <p className={styles.note}>A catalog entry for your own reference. DevPilot does not connect to the provider.</p>
      <Input label="Name" required autoComplete="off" {...fieldProps('name')} />
      <Input label="Website" type="url" inputMode="url" autoComplete="off" placeholder="https://" {...fieldProps('websiteUrl')} />
      <Textarea label="Notes" rows={5} {...fieldProps('notes')} />

      {submitError ? (
        <ErrorState className={styles.submitError} title="The provider was not saved" error={submitError} />
      ) : null}

      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={pending} disabled={requireChanges && !changed}>
          {submitLabel}
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
