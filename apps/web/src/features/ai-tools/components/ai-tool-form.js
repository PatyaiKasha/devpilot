import { useEffect, useRef, useState } from 'react';

import { isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Checkbox } from '../../../components/form/checkbox.js';
import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useUnsavedChanges } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { AI_TOOL_CATEGORY_OPTIONS } from '../ai-tool-display.js';
import { AI_TOOL_FIELDS, fieldErrorsFrom, validateAiToolForm } from '../ai-tool-form-values.js';

import styles from './ai-tool-form.module.css';

/**
 * The create and edit form of an AI tool (contract §7.3). It holds registry
 * details only: no API keys, secrets or connection settings belong here.
 *
 * Values are checked with the contract's input schema before `onSubmit`
 * runs; `onSubmit(input)` gets the normalized payload and returns a promise.
 * If it rejects, a `VALIDATION_ERROR` with field details marks those fields;
 * anything else is shown above the buttons with its request ID.
 *
 * - `requireChanges`: Save stays disabled until a value differs from
 *   `initialValues` (edit form).
 */
export function AiToolForm({ initialValues, submitLabel, requireChanges = false, onSubmit, onCancel }) {
  const formRef = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);

  const focusRequest = useRef(null);

  const changed = AI_TOOL_FIELDS.some((field) => values[field] !== initialValues[field]);
  // Not while saving: a create page opens the new record before the form is gone.
  useUnsavedChanges(changed && !pending);

  // Focus the first invalid field once it is enabled again (fields are
  // disabled while the request is pending).
  useEffect(() => {
    if (pending || !focusRequest.current) return;
    formRef.current?.elements.namedItem(focusRequest.current)?.focus();
    focusRequest.current = null;
  }, [errors, pending]);

  function showFieldErrors(fieldErrors) {
    setErrors(fieldErrors);
    focusRequest.current = AI_TOOL_FIELDS.find((field) => fieldErrors[field]) ?? null;
  }

  function handleChange(event) {
    const { name, type, value, checked } = event.target;
    setValues((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const result = validateAiToolForm(values);
    setSubmitError(null);
    if (result.errors) {
      showFieldErrors(result.errors);
      return;
    }

    setErrors({});
    setPending(true);
    try {
      await onSubmit(result.input);
    } catch (error) {
      const fieldErrors = isApiError(error, 'VALIDATION_ERROR') ? fieldErrorsFrom(error.details) : {};
      if (Object.keys(fieldErrors).length > 0) showFieldErrors(fieldErrors);
      else setSubmitError(error);
    } finally {
      setPending(false);
    }
  }

  const fieldProps = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: handleChange,
    disabled: pending,
  });

  return (
    <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
      <Input label="Name" required autoComplete="off" {...fieldProps('name')} />
      <Select
        label="Category"
        required
        placeholder={initialValues.category === '' ? 'Choose a category' : undefined}
        options={AI_TOOL_CATEGORY_OPTIONS}
        {...fieldProps('category')}
      />
      <Input
        label="Website"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://"
        {...fieldProps('websiteUrl')}
      />
      <Textarea label="Description" rows={3} {...fieldProps('description')} />
      <Textarea label="Notes" rows={5} {...fieldProps('notes')} />
      <Checkbox
        label="Enabled"
        name="isEnabled"
        checked={values.isEnabled}
        error={errors.isEnabled}
        onChange={handleChange}
        disabled={pending}
        hint="A registry setting for your own reference. DevPilot does not connect to the tool."
      />

      {submitError ? (
        <ErrorState className={styles.submitError} title="The tool was not saved" error={submitError} />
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
