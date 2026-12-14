import { classNames } from '../class-names.js';

import styles from './button.module.css';

/**
 * Text button.
 *
 * - `variant`: `primary` (accent fill, one per view), `secondary` (default),
 *   `ghost` (toolbars, low emphasis) or `danger` (destructive actions).
 * - `size`: `md` (default) or `sm`.
 * - `loading`: shows a spinner, sets `aria-busy` and blocks clicks.
 * - `type` defaults to `button`, so a button never submits a form by accident.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className,
  children,
  ref,
  ...props
}) {
  return (
    <button
      ref={ref}
      type={type}
      className={classNames(styles.button, styles[variant], styles[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <span className={styles.spinner} aria-hidden="true" /> : null}
      <span className={styles.label}>{children}</span>
    </button>
  );
}
