import { classNames } from '../class-names.js';

import { Field } from './field.js';
import styles from './form.module.css';

/**
 * A labelled native <select>. Pass `options` as `[{ value, label }]`;
 * `placeholder` adds a first, empty option.
 */
export function Select({
  id,
  label,
  hideLabel,
  hint,
  error,
  required,
  options = [],
  placeholder,
  className,
  inputClassName,
  ref,
  ...props
}) {
  return (
    <Field id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => (
        <span className={styles.selectWrapper}>
          <select
            ref={ref}
            className={classNames(styles.control, styles.select, inputClassName)}
            {...controlProps}
            {...props}
          >
            {placeholder === undefined ? null : <option value="">{placeholder}</option>}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
        </span>
      )}
    </Field>
  );
}
