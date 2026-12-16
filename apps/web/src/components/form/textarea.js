import { classNames } from '../class-names.js';

import { Field } from './field.js';
import styles from './form.module.css';

/** A labelled multi-line text input; props as Input, `rows` defaults to 4. */
export function Textarea({ id, label, hideLabel, hint, error, required, rows = 4, className, inputClassName, ref, ...props }) {
  return (
    <Field id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => (
        <textarea
          ref={ref}
          rows={rows}
          className={classNames(styles.control, styles.textarea, inputClassName)}
          {...controlProps}
          {...props}
        />
      )}
    </Field>
  );
}
