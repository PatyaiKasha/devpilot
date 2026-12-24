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
import { listKnowledgeDocuments } from '../knowledge-api.js';
import { KNOWLEDGE_CATEGORY_OPTIONS } from '../knowledge-display.js';
import {
  fieldErrorsFrom,
  GLOBAL_SCOPE,
  KNOWLEDGE_FIELDS,
  validateKnowledgeForm,
} from '../knowledge-form-values.js';

import styles from './knowledge-form.module.css';
import { MarkdownView } from './markdown-view.js';

// API errors that belong to the Scope field (contract §7.7).
const PROJECT_ERRORS = ['PROJECT_NOT_FOUND', 'PROJECT_ARCHIVED'];

/**
 * Scope choices: Global, then the active projects. The document's current
 * project stays listed even when it was archived since: keeping it is
 * allowed, choosing an archived project is not.
 */
function scopeOptions(projects, current) {
  const options = [
    { value: GLOBAL_SCOPE, label: 'Global (all projects)' },
    ...projects.filter((project) => project.status === 'active').map((project) => ({ value: project.id, label: project.name })),
  ];
  if (current !== GLOBAL_SCOPE && !options.some((option) => option.value === current)) {
    const project = projects.find((item) => item.id === current);
    options.push({ value: current, label: project ? `${project.name} (archived)` : 'Current project' });
  }
  return options;
}

/**
 * The create and edit form of a knowledge document (contract §7.7), with a
 * Markdown editor and a preview rendered exactly as the document page
 * renders it (sanitized).
 *
 * Values are checked with the contract's input schema before `onSubmit`
 * runs; `onSubmit(input)` gets the normalized payload and returns a promise.
 * If it rejects, a `VALIDATION_ERROR` with field details marks those fields,
 * a project error marks the Scope field, anything else is shown above the
 * buttons with its request ID.
 *
 * - `projects`: every loaded project (active and archived).
 * - `requireChanges`: Save stays disabled until a value differs from
 *   `initialValues` (edit form).
 */
export function KnowledgeForm({ initialValues, projects, submitLabel, requireChanges = false, onSubmit, onCancel }) {
  const formRef = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(false);

  const usedTags = useRecentNames('used-tags', listKnowledgeDocuments, (document) => document.tags);

  const focusRequest = useRef(null);

  const changed = KNOWLEDGE_FIELDS.some((field) => values[field] !== initialValues[field]);
  // Not while saving: a create page opens the new record before the form is gone.
  useUnsavedChanges(changed && !pending);

  // Focus the first invalid field once it is enabled again (fields are
  // disabled while the request is pending, and the editor hidden in preview).
  useEffect(() => {
    if (pending || preview || !focusRequest.current) return;
    formRef.current?.elements.namedItem(focusRequest.current)?.focus();
    focusRequest.current = null;
  }, [errors, pending, preview]);

  function showFieldErrors(fieldErrors) {
    setErrors(fieldErrors);
    focusRequest.current = KNOWLEDGE_FIELDS.find((field) => fieldErrors[field]) ?? null;
    if (fieldErrors.content) setPreview(false);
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
    if (pending) return;

    const result = validateKnowledgeForm(values);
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
      <div className={styles.row}>
        <Select label="Scope" options={scopeOptions(projects, initialValues.projectId)} {...fieldProps('projectId')} />
        <Select label="Category" options={KNOWLEDGE_CATEGORY_OPTIONS} {...fieldProps('category')} />
      </div>
      <SuggestListInput
        label="Tags"
        suggestions={usedTags.names}
        onFocus={usedTags.load}
        onValueChange={(value) => setValue('tags', value)}
        hint="Press Enter or type a comma after each tag."
        name="tags"
        value={values.tags}
        error={errors.tags}
        disabled={pending}
      />

      <div className={styles.editor}>
        <div className={styles.modes} role="group" aria-label="Editor view">
          <Button size="sm" variant={preview ? 'ghost' : 'secondary'} aria-pressed={!preview} onClick={() => setPreview(false)}>
            Write
          </Button>
          <Button size="sm" variant={preview ? 'secondary' : 'ghost'} aria-pressed={preview} onClick={() => setPreview(true)}>
            Preview
          </Button>
        </div>
        {preview ? (
          <section className={styles.preview} aria-label="Rendered preview">
            {values.content.trim() === '' ? (
              <p className={styles.muted}>Nothing to preview yet.</p>
            ) : (
              <MarkdownView content={values.content} />
            )}
          </section>
        ) : (
          <Textarea
            label="Content"
            required
            rows={18}
            inputClassName={styles.source}
            hint="Markdown: headings, lists, links, code blocks and tables. HTML is not rendered."
            {...fieldProps('content')}
          />
        )}
      </div>

      {submitError ? (
        <ErrorState className={styles.submitError} title="The document was not saved" error={submitError} />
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
