import { useEffect, useRef, useState } from 'react';

import { ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Input } from '../../../components/form/input.js';
import { SuggestListInput } from '../../../components/form/suggest-list-input.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useUnsavedChanges } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { EMPTY_FORM_VALUES, fieldErrorsFrom, PROJECT_FIELDS, validateProjectForm } from '../project-form-values.js';
import { techStackSuggestions } from '../tech-stack-suggestions.js';
import { useProjectChoices } from '../use-project-choices.js';

import { FolderDialog } from './folder-dialog.js';
import styles from './project-form.module.css';

/**
 * The create and edit form of a project (contract §7.1).
 *
 * Values are checked with the contract's input schema before `onSubmit`
 * runs; `onSubmit(input)` gets the normalized payload and returns a promise.
 * If it rejects, a `VALIDATION_ERROR` with field details marks those fields,
 * anything else is shown above the buttons with its request ID.
 *
 * - `requireChanges`: Save stays disabled until a value differs from
 *   `initialValues` (edit form).
 * - `disabled`: the whole form is read-only (an archived project, G-07).
 */
export function ProjectForm({
  initialValues = EMPTY_FORM_VALUES,
  submitLabel,
  cancelHref,
  requireChanges = false,
  disabled = false,
  onSubmit,
}) {
  const formRef = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);

  const [browsing, setBrowsing] = useState(false);

  // The names other projects use, loaded when the Tech stack field is first
  // used. Until then, or if that fails, the built-in names are suggested.
  const [suggesting, setSuggesting] = useState(false);
  const { projects } = useProjectChoices({ enabled: suggesting });

  const focusRequest = useRef(null);

  const changed = PROJECT_FIELDS.some((field) => values[field] !== initialValues[field]);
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
    focusRequest.current = PROJECT_FIELDS.find((field) => fieldErrors[field]) ?? null;
  }

  function handleChange(event) {
    setValue(event.target.name, event.target.value);
  }

  function setValue(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending || disabled) return;

    const result = validateProjectForm(values);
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
      if (Object.keys(fieldErrors).length > 0) {
        showFieldErrors(fieldErrors);
      } else if (isApiError(error, 'PROJECT_NAME_CONFLICT')) {
        showFieldErrors({ name: ERROR_CODE_MESSAGES.PROJECT_NAME_CONFLICT });
      } else if (isApiError(error, 'INVALID_PROJECT_PATH')) {
        showFieldErrors({ localPath: ERROR_CODE_MESSAGES.INVALID_PROJECT_PATH });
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
    disabled: disabled || pending,
  });

  return (
    <>
      <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
        <Input label="Name" required autoComplete="off" {...fieldProps('name')} />
        <Textarea label="Description" rows={3} hint="What the project is and who it is for." {...fieldProps('description')} />
        <SuggestListInput
          label="Tech stack"
          suggestions={techStackSuggestions(projects)}
          onFocus={() => setSuggesting(true)}
          onValueChange={(value) => setValue('techStack', value)}
          hint="Separate technologies with commas, for example: Next.js, PostgreSQL."
          name="techStack"
          value={values.techStack}
          error={errors.techStack}
          disabled={disabled || pending}
        />
        <Input
          label="Repository URL"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder="https://github.com/…"
          {...fieldProps('repositoryUrl')}
        />
        <Input
          label="Local folder"
          autoComplete="off"
          spellCheck={false}
          hint="The project’s Git folder on the computer that runs DevPilot. Agents work in it."
          action={
            <Button onClick={() => setBrowsing(true)} disabled={disabled || pending}>
              Browse…
            </Button>
          }
          {...fieldProps('localPath')}
        />
        <Textarea
          label="Instructions"
          rows={8}
          hint="Context for working on this project: conventions, constraints, where things are."
          {...fieldProps('instructions')}
        />

        {submitError ? (
          <ErrorState className={styles.submitError} title="The project was not saved" error={submitError} />
        ) : null}

        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={pending} disabled={disabled || (requireChanges && !changed)}>
            {submitLabel}
          </Button>
          {cancelHref ? <ButtonLink href={cancelHref}>Cancel</ButtonLink> : null}
        </div>
      </form>
      <FolderDialog
        open={browsing}
        onClose={() => setBrowsing(false)}
        onChoose={(path) => {
          setValue('localPath', path);
          setBrowsing(false);
        }}
      />
    </>
  );
}
