import { useEffect, useRef, useState } from 'react';

import { isApiError } from '../../api/index.js';
import { useUnsavedChanges } from '../../unsaved-changes/unsaved-changes-provider.js';

/**
 * State and submit flow of a catalog form (provider or model).
 *
 * Values are checked with `validate(values)` (`{ input }` or `{ errors }`)
 * before `onSubmit(input)` runs. If `onSubmit` rejects, a `VALIDATION_ERROR`
 * with field details marks those fields (`fieldErrors(details)`),
 * `apiFieldErrors(error)` may map another error to a field, and anything else
 * becomes `submitError`. The first invalid field gets the focus.
 *
 * Returns `{ formRef, values, errors, submitError, pending, changed,
 * handleChange, handleSubmit }`. `handleChange` reads checkboxes as booleans.
 */
export function useCatalogForm({ initialValues, fields, validate, fieldErrors, apiFieldErrors = () => null, onSubmit }) {
  const formRef = useRef(null);
  const focusRequest = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);

  const changed = fields.some((field) => values[field] !== initialValues[field]);
  // Not while saving: a create page opens the new record before the form is gone.
  useUnsavedChanges(changed && !pending);

  // Focus the first invalid field once it is enabled again (fields are
  // disabled while the request is pending).
  useEffect(() => {
    if (pending || !focusRequest.current) return;
    formRef.current?.elements.namedItem(focusRequest.current)?.focus();
    focusRequest.current = null;
  }, [errors, pending]);

  function showFieldErrors(next) {
    setErrors(next);
    focusRequest.current = fields.find((field) => next[field]) ?? null;
  }

  function handleChange(event) {
    const { name, type, value, checked } = event.target;
    setValues((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const result = validate(values);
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
      const detailErrors = isApiError(error, 'VALIDATION_ERROR') ? fieldErrors(error.details) : {};
      const mapped = Object.keys(detailErrors).length > 0 ? detailErrors : apiFieldErrors(error);
      if (mapped && Object.keys(mapped).length > 0) showFieldErrors(mapped);
      else setSubmitError(error);
    } finally {
      setPending(false);
    }
  }

  return { formRef, values, errors, submitError, pending, changed, handleChange, handleSubmit };
}
