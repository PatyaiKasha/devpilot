import { useId } from 'react';

import { classNames } from '../class-names.js';

import styles from './form.module.css';

/**
 * A labelled checkbox: the box, then its label on the same line, with an
 * optional `hint` and `error` announced with it. Other props go to the
 * <input> (`checked`, `onChange`, `name`, `disabled`…).
 */
export function Checkbox({ id, label, hint, error, className, ref, ...props }) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={classNames(styles.field, className)}>
      <span className={styles.checkboxRow}>
        <input
          ref={ref}
          id={controlId}
          type="checkbox"
          className={styles.checkbox}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          {...props}
        />
        <label className={styles.checkboxLabel} htmlFor={controlId}>
          {label}
        </label>
      </span>
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className={classNames(styles.hint, styles.checkboxHint)}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
