import { AGENT_PROFILE_LIMITS } from '@devpilot/contracts';
import { useEffect, useRef, useState } from 'react';

import { isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { Checkbox } from '../../../components/form/checkbox.js';
import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { Textarea } from '../../../components/form/textarea.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { useUnsavedChanges } from '../../../unsaved-changes/unsaved-changes-provider.js';
import {
  AGENT_PROFILE_FIELDS,
  fieldErrorsFrom,
  formValuesChanged,
  invalidReferenceIds,
  NO_PREFERENCE,
  validateAgentProfileForm,
} from '../agent-profile-form-values.js';

import styles from './agent-profile-form.module.css';
import { ReferencePicker } from './reference-picker.js';

const count = new Intl.NumberFormat('en-US');

/** Tool choices: every tool by name; a disabled one says so. A stored ID not loaded stays selectable. */
export function toolOptions(tools, current) {
  const options = tools.map((tool) => ({ value: tool.id, label: tool.isEnabled ? tool.name : `${tool.name} (disabled)` }));
  if (current !== NO_PREFERENCE && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: 'Current tool (not listed)' });
  }
  return options;
}

/** Model choices: "Model · Provider", by model name. A stored ID not loaded stays selectable. */
export function modelOptions(models, providersById, current) {
  const options = models.map((model) => {
    const provider = providersById.get(model.providerId);
    return { value: model.id, label: provider ? `${model.name} · ${provider.name}` : model.name };
  });
  if (current !== NO_PREFERENCE && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: 'Current model (not listed)' });
  }
  return options;
}

/** Project choices: active projects only (an archived one cannot be added, G-08). */
function projectOptions(projects) {
  return projects.filter((project) => project.status === 'active').map((project) => ({ value: project.id, label: project.name }));
}

/** Document choices: non-archived documents by title, with their scope as a hint. */
function documentOptions(documents, projectsById) {
  return documents.map((document) => ({
    value: document.id,
    label: document.title,
    hint: document.projectId === null ? 'Global' : (projectsById.get(document.projectId)?.name ?? 'Project document'),
  }));
}

/**
 * The create and edit form of an agent profile (contract §7.6): the
 * instructions editor, the preferred tool and model, capabilities, and the
 * projects and documents the profile refers to. It saves a configuration;
 * nothing runs.
 *
 * Values are checked with the contract's input schema before `onSubmit`
 * runs; `onSubmit(input)` gets the normalized payload and returns a promise.
 * If it rejects, a `VALIDATION_ERROR` or `INVALID_REFERENCE` with details
 * marks those fields (and the refused references), anything else is shown
 * above the buttons with its request ID.
 *
 * - `choices`: from `useReferenceChoices()`, loaded.
 * - `requireChanges`: Save stays disabled until a value differs from
 *   `initialValues` (edit form).
 */
export function AgentProfileForm({ initialValues, choices, submitLabel, requireChanges = false, onSubmit, onCancel }) {
  const formRef = useRef(null);
  const focusRequest = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [refused, setRefused] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);

  const changed = formValuesChanged(initialValues, values);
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
    focusRequest.current = AGENT_PROFILE_FIELDS.find((field) => fieldErrors[field]) ?? null;
  }

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
    if (refused[name]) setRefused((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const result = validateAgentProfileForm(values);
    setSubmitError(null);
    setRefused({});
    if (result.errors) {
      showFieldErrors(result.errors);
      return;
    }

    setErrors({});
    setPending(true);
    try {
      await onSubmit(result.input);
    } catch (error) {
      const fieldErrors = isApiError(error, 'VALIDATION_ERROR', 'INVALID_REFERENCE') ? fieldErrorsFrom(error.details) : {};
      if (Object.keys(fieldErrors).length > 0) {
        setRefused(invalidReferenceIds(error.details, result.input));
        showFieldErrors(fieldErrors);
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
    onChange: (event) => setField(name, event.target.value),
    disabled: pending,
  });

  const pickerProps = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    invalidIds: refused[name],
    onChange: (ids) => setField(name, ids),
    disabled: pending,
  });

  return (
    <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.row}>
        <Input label="Name" required autoComplete="off" {...fieldProps('name')} />
        <Input
          label="Role"
          required
          autoComplete="off"
          hint="Free text, for example: reviewer, planner."
          {...fieldProps('role')}
        />
      </div>
      <Textarea label="Description" rows={2} {...fieldProps('description')} />

      <Textarea
        label="Instructions"
        required
        rows={14}
        inputClassName={styles.instructions}
        hint={`The guidance this configuration gives an agent. ${count.format(values.instructions.length)} / ${count.format(AGENT_PROFILE_LIMITS.INSTRUCTIONS_MAX)} characters.`}
        {...fieldProps('instructions')}
      />

      <div className={styles.row}>
        <Select
          label="Preferred tool"
          placeholder="No preference"
          options={toolOptions(choices.tools, initialValues.preferredToolId)}
          {...fieldProps('preferredToolId')}
        />
        <Select
          label="Preferred model"
          placeholder="No preference"
          options={modelOptions(choices.models, choices.providersById, initialValues.preferredModelId)}
          {...fieldProps('preferredModelId')}
        />
      </div>
      <Input
        label="Capabilities"
        autoComplete="off"
        hint="Separate capabilities with commas, for example: code_review, testing. They describe the profile; nothing checks them."
        {...fieldProps('capabilities')}
      />

      <div className={styles.row}>
        <ReferencePicker
          legend="Projects"
          hint="The projects this profile is meant for."
          options={projectOptions(choices.projects)}
          emptyText="No active projects."
          missingLabel={(id) => {
            const project = choices.projectsById.get(id);
            return project ? `${project.name} (archived)` : 'Unavailable project';
          }}
          {...pickerProps('projectIds')}
        />
        <ReferencePicker
          legend="Knowledge documents"
          hint="Context this profile refers to."
          options={documentOptions(choices.documents, choices.projectsById)}
          emptyText="No knowledge documents."
          missingLabel={() => 'Archived or unavailable document'}
          {...pickerProps('knowledgeDocumentIds')}
        />
      </div>

      <Checkbox
        name="isEnabled"
        label="Enabled"
        hint="An enabled profile can be selected as a configuration. It does not start or run anything."
        checked={values.isEnabled}
        disabled={pending}
        onChange={(event) => setField('isEnabled', event.target.checked)}
      />

      {submitError ? (
        <ErrorState className={styles.submitError} title="The profile was not saved" error={submitError} />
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
