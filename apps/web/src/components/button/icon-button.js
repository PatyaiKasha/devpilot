import { classNames } from '../class-names.js';

import styles from './button.module.css';

/**
 * A square button that shows only an icon. `label` is required: it is the
 * accessible name (`aria-label`) and the native tooltip (`title`).
 * `variant` and `size` work as on Button; the default variant is `ghost`.
 */
export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  type = 'button',
  className,
  children,
  ref,
  ...props
}) {
  if (!label) throw new Error('IconButton needs a label');
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={classNames(styles.button, styles.icon, styles[variant], styles[size], className)}
      {...props}
    >
      <span className={styles.iconGlyph} aria-hidden="true">
        {children}
      </span>
    </button>
  );
}
