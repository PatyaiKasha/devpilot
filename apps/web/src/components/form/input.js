import { classNames } from '../class-names.js';

import { Field } from './field.js';
import styles from './form.module.css';

/**
 * A labelled single-line text input. `label` is required; `hint` and `error`
 * are announced with the control. `action` is a button at the end of the
 * input that fills it in. Other props go to the <input>.
 */
export function Input({ id, label, hideLabel, hint, error, required, className, inputClassName, action, ref, ...props }) {
  return (
    <Field id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => {
        const input = <input ref={ref} className={classNames(styles.control, inputClassName)} {...controlProps} {...props} />;
        if (!action) return input;
        return (
          <div className={styles.withAction}>
            {input}
            {action}
          </div>
        );
      }}
    </Field>
  );
}
