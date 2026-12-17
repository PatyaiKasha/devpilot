import { useId } from 'react';

import { classNames } from '../../../components/class-names.js';

import styles from './reference-picker.module.css';

/**
 * A list of checkboxes for a reference array (`projectIds`,
 * `knowledgeDocumentIds`, contract §7.6). `options` are
 * `[{ value, label, hint }]`; `value` is the array of checked IDs.
 *
 * A checked ID that is not among `options` (archived since, or not loaded)
 * stays listed, named by `missingLabel(id)`, so saving never drops it silently: the
 * user unticks it on purpose (G-08 keeps stored references). `invalidIds`
 * marks the IDs the API refused.
 */
export function ReferencePicker({
  name,
  legend,
  hint,
  error,
  options,
  value,
  onChange,
  disabled,
  emptyText,
  missingLabel,
  invalidIds = [],
}) {
  const baseId = useId();
  const hintId = hint ? `${baseId}-hint` : undefined;
  const errorId = error ? `${baseId}-error` : undefined;
  const known = new Set(options.map((option) => option.value));
  const items = [
    ...options,
    ...value.filter((id) => !known.has(id)).map((id) => ({ value: id, label: missingLabel(id), missing: true })),
  ];
  const checked = new Set(value);
  const invalid = new Set(invalidIds);

  function toggle(id) {
    onChange(checked.has(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  return (
    <fieldset
      className={styles.picker}
      aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
    >
      <legend className={styles.legend}>{legend}</legend>
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <ul className={classNames(styles.list, error && styles.invalid)}>
          {items.map((item, index) => {
            const id = `${baseId}-${index}`;
            return (
              <li key={item.value} className={styles.item}>
                <input
                  id={id}
                  type="checkbox"
                  className={styles.checkbox}
                  // The first box carries the field name: the form focuses it on an error.
                  name={index === 0 ? name : undefined}
                  aria-invalid={invalid.has(item.value) ? true : undefined}
                  checked={checked.has(item.value)}
                  disabled={disabled}
                  onChange={() => toggle(item.value)}
                />
                <label htmlFor={id} className={styles.label}>
                  <span className={classNames(item.missing && styles.missing)}>{item.label}</span>
                  {item.hint ? <span className={styles.itemHint}>{item.hint}</span> : null}
                  {invalid.has(item.value) ? <span className={styles.refused}>Not available</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
