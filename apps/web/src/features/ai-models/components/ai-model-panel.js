import { ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { Dialog } from '../../../components/dialog/dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Checkbox } from '../../../components/form/checkbox.js';
import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { formatDateTime } from '../../projects/format.js';
import { createAiModel, updateAiModel } from '../ai-catalog-api.js';
import {
  AI_MODEL_FIELDS,
  aiModelFieldErrors,
  aiModelToFormValues,
  changedModelFields,
  emptyAiModelFormValues,
  validateAiModelForm,
} from '../ai-model-form-values.js';
import { useCatalogForm } from '../use-catalog-form.js';

import styles from './catalog-form.module.css';

/**
 * The side panel that adds an AI model or edits one (contract §8.5).
 *
 * - `panel`: `null` (closed), `{ mode: 'create', providerId }` (the provider
 *   preselected, or empty) or `{ mode: 'edit', model }`.
 * - `providers`: the loaded providers, for the Provider field.
 * - `onSaved(model)` gets the model the API returned; the panel then closes.
 */
export function AiModelPanel({ panel, providers, onClose, onSaved }) {
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const editing = panel?.mode === 'edit';

  async function submit(input) {
    const changes = editing ? changedModelFields(panel.model, input) : null;
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    const saved = editing ? await updateAiModel(panel.model.id, changes) : await createAiModel(input);
    toast.show({ title: editing ? 'Model saved' : 'Model added', description: saved.name, tone: 'success' });
    onSaved(saved);
  }

  const close = () => confirmLeave(onClose);

  return (
    <Dialog open={panel !== null} onClose={close} title={editing ? 'Edit model' : 'New model'} placement="side">
      {panel ? (
        <>
          {editing ? (
            <dl className={styles.meta}>
              <dt>Created</dt>
              <dd>
                <time dateTime={panel.model.createdAt}>{formatDateTime(panel.model.createdAt)}</time>
              </dd>
              <dt>Updated</dt>
              <dd>
                <time dateTime={panel.model.updatedAt}>{formatDateTime(panel.model.updatedAt)}</time>
              </dd>
            </dl>
          ) : null}
          <AiModelForm
            key={editing ? panel.model.id : 'create'}
            initialValues={
              editing ? aiModelToFormValues(panel.model) : emptyAiModelFormValues({ providerId: panel.providerId })
            }
            providers={providers}
            submitLabel={editing ? 'Save changes' : 'Add model'}
            requireChanges={editing}
            onSubmit={submit}
            onCancel={close}
          />
        </>
      ) : null}
    </Dialog>
  );
}

/** Provider choices by name; a current provider missing from the list stays selectable. */
function providerOptions(providers, current) {
  const options = providers.map((provider) => ({ value: provider.id, label: provider.name }));
  if (current !== '' && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: 'Current provider' });
  }
  return options;
}

/**
 * Model details (contract §7.5). Prices, context window and capabilities are
 * the user's own notes: an empty value is stored as null and shown as
 * unknown, never as 0.
 */
function AiModelForm({ initialValues, providers, submitLabel, requireChanges, onSubmit, onCancel }) {
  const { formRef, values, errors, submitError, pending, changed, handleChange, handleSubmit } = useCatalogForm({
    initialValues,
    fields: AI_MODEL_FIELDS,
    validate: validateAiModelForm,
    fieldErrors: aiModelFieldErrors,
    apiFieldErrors: (error) =>
      isApiError(error, 'PROVIDER_NOT_FOUND') ? { providerId: ERROR_CODE_MESSAGES.PROVIDER_NOT_FOUND } : null,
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
      <Select
        label="Provider"
        required
        placeholder={initialValues.providerId === '' ? 'Choose a provider' : undefined}
        options={providerOptions(providers, initialValues.providerId)}
        {...fieldProps('providerId')}
      />
      <Input label="Name" required autoComplete="off" {...fieldProps('name')} />
      <Input
        label="Model key"
        autoComplete="off"
        spellCheck={false}
        hint="The identifier the provider uses, for example gpt-4.1."
        {...fieldProps('modelKey')}
      />
      <Textarea label="Description" rows={3} {...fieldProps('description')} />
      <Input
        label="Capabilities"
        autoComplete="off"
        hint="Separate capabilities with commas, for example: reasoning, coding."
        {...fieldProps('capabilities')}
      />
      <Input
        label="Context window"
        inputMode="numeric"
        autoComplete="off"
        hint="In tokens. Leave empty if unknown."
        {...fieldProps('contextWindow')}
      />
      <fieldset className={styles.fieldset}>
        <legend className={styles.note}>
          Prices per 1 million tokens, as you record them. Leave a price empty if unknown: it is shown as unknown, not 0.
        </legend>
        <div className={styles.row}>
          <Input label="Input price" inputMode="decimal" autoComplete="off" {...fieldProps('inputPricePerMillion')} />
          <Input label="Output price" inputMode="decimal" autoComplete="off" {...fieldProps('outputPricePerMillion')} />
          <Input label="Currency" autoComplete="off" maxLength={3} spellCheck={false} {...fieldProps('currency')} />
        </div>
      </fieldset>
      <Textarea label="Notes" rows={4} {...fieldProps('notes')} />
      <Checkbox
        label="Preferred model"
        name="isPreferred"
        checked={values.isPreferred}
        error={errors.isPreferred}
        onChange={handleChange}
        disabled={pending}
        hint="Only one model is preferred: choosing this one clears the previous choice."
      />

      {submitError ? (
        <ErrorState className={styles.submitError} title="The model was not saved" error={submitError} />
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
