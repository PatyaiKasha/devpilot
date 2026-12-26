import { useEffect, useRef, useState } from 'react';

import { ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { SuggestListInput } from '../../../components/form/suggest-list-input.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useRecentNames } from '../../../hooks/use-recent-names.js';
import { useUnsavedChanges } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { TASK_PRIORITY_OPTIONS } from '../task-display.js';
import { fieldErrorsFrom, NO_PROJECT, TASK_FIELDS, validateTaskForm } from '../task-form-values.js';
import { listTasks } from '../tasks-api.js';

import styles from './task-form.module.css';

// API errors that belong to the Project field (contract §7.2).
const PROJECT_ERRORS = ['PROJECT_NOT_FOUND', 'PROJECT_ARCHIVED'];

/**
 * Project choices: No project, then the active projects. The task's current
 * project stays listed even when it was archived since: keeping it is allowed,
 * choosing an archived project is not (contract §7.2).
 */
function projectOptions(projects, current) {
  const options = [
    { value: NO_PROJECT, label: 'No project' },
    ...projects.filter((project) => project.status === 'active').map((project) => ({ value: project.id, label: project.name })),
  ];
  if (current !== NO_PROJECT && !options.some((option) => option.value === current)) {
    const project = projects.find((item) => item.id === current);
    options.push({ value: current, label: project ? `${project.name} (archived)` : 'Current project' });
  }
  return options;
}

const saveNow = (save) => save();

/**
 * The create and edit form of a task (contract §7.2). Status is not here:
 * it changes through its own endpoint (contract §8.2).
 *
 * Values are checked with the contract's input schema before `onSubmit`
 * runs; `onSubmit(input)` gets the normalized payload and returns a promise.
 * If it rejects, a `VALIDATION_ERROR` with field details marks those fields,
 * a project error marks the Project field, anything else is shown above the
 * buttons with its request ID.
 *
 * - `projects`: every loaded project (active and archived).
 * - `confirmSubmit(save)`: called with valid values instead of saving at once;
 *   it runs `save` now, later or not at all. The form stays editable until then.
 * - `requireChanges`: Save stays disabled until a value differs from
 *   `initialValues` (edit form).
 * - `onDelete`: adds a Delete button (edit form); it asks before it deletes.
 */
export function TaskForm({ initialValues, projects, submitLabel, requireChanges = false, confirmSubmit = saveNow, onSubmit, onCancel, onDelete }) {
  const formRef = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);

  const usedLabels = useRecentNames('used-labels', listTasks, (task) => task.labels);

  const focusRequest = useRef(null);

  const changed = TASK_FIELDS.some((field) => values[field] !== initialValues[field]);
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
    focusRequest.current = TASK_FIELDS.find((field) => fieldErrors[field]) ?? null;
  }

  function handleChange(event) {
    setValue(event.target.name, event.target.value);
  }

  function setValue(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const result = validateTaskForm(values);
    setSubmitError(null);
    if (result.errors) {
      showFieldErrors(result.errors);
      return;
    }

    setErrors({});
    confirmSubmit(() => save(result.input));
  }

  async function save(input) {
    setPending(true);
    try {
      await onSubmit(input);
    } catch (error) {
      const fieldErrors = isApiError(error, 'VALIDATION_ERROR') ? fieldErrorsFrom(error.details) : {};
      if (Object.keys(fieldErrors).length > 0) {
        showFieldErrors(fieldErrors);
      } else if (isApiError(error, ...PROJECT_ERRORS)) {
        showFieldErrors({ projectId: ERROR_CODE_MESSAGES[error.code] });
      } else {
        setSubmitError(error);
      }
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
      <Input label="Title" required autoComplete="off" {...fieldProps('title')} />
      <Textarea label="Description" rows={5} {...fieldProps('description')} />
      <Select label="Project" options={projectOptions(projects, initialValues.projectId)} {...fieldProps('projectId')} />
      <div className={styles.row}>
        <Select label="Priority" options={TASK_PRIORITY_OPTIONS} {...fieldProps('priority')} />
        <Input label="Due date" type="date" {...fieldProps('dueDate')} />
      </div>
      <SuggestListInput
        label="Labels"
        suggestions={usedLabels.names}
        onFocus={usedLabels.load}
        onValueChange={(value) => setValue('labels', value)}
        hint="Press Enter or type a comma after each label."
        name="labels"
        value={values.labels}
        error={errors.labels}
        disabled={pending}
      />

      {submitError ? (
        <ErrorState className={styles.submitError} title="The task was not saved" error={submitError} />
      ) : null}

      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={pending} disabled={requireChanges && !changed}>
          {submitLabel}
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        {onDelete ? (
          <Button variant="danger" className={styles.delete} onClick={onDelete} disabled={pending}>
            Delete
          </Button>
        ) : null}
      </div>
    </form>
  );
}
