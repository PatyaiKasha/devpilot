import { classNames } from '../class-names.js';

import { Field } from './field.js';
import styles from './form.module.css';

/**
 * A labelled single-line text input. `label` is required; `hint` and `error`
 * are announced with the control. Other props go to the <input>.
 */
export function Input({ id, label, hideLabel, hint, error, required, className, inputClassName, ref, ...props }) {
  return (
    <Field id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => (
        <input ref={ref} className={classNames(styles.control, inputClassName)} {...controlProps} {...props} />
      )}
    </Field>
  );
}
