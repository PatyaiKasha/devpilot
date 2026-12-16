import { useId } from 'react';

import { classNames } from '../class-names.js';

import styles from './form.module.css';

/**
 * Label, control, hint and error for one form control. Used by Input,
 * Textarea and Select: `children(controlProps)` renders the control with the
 * id, `aria-describedby`, `aria-invalid` and `required` wired up.
 * `hideLabel` keeps the label for assistive technology only, for a control
 * whose purpose the layout already shows (e.g. a status select in a table row).
 */
export function Field({ id, label, hideLabel = false, hint, error, required, className, children }) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={classNames(styles.field, className)}>
      <label className={classNames(styles.label, hideLabel && styles.visuallyHidden)} htmlFor={controlId}>
        {label}
        {required ? (
          <span className={styles.required} aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children({
        id: controlId,
        required,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
      })}
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
