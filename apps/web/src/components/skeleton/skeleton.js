import { classNames } from '../class-names.js';

import styles from './skeleton.module.css';

/**
 * A placeholder shape while content loads. Hidden from assistive technology:
 * mark the loading region itself with `aria-busy` and a text status.
 *
 * - `variant`: `text` (default; `lines` stacked lines, the last one shorter),
 *   `block` or `circle`.
 * - `width` and `height` accept any CSS length.
 */
export function Skeleton({ variant = 'text', lines = 1, width, height, className }) {
  const style = { width, height };
  if (variant === 'text' && lines > 1) {
    return (
      <span className={classNames(styles.stack, className)} aria-hidden="true" style={{ width }}>
        {Array.from({ length: lines }, (_, index) => (
          <span key={index} className={classNames(styles.skeleton, styles.text, index === lines - 1 && styles.last)} />
        ))}
      </span>
    );
  }
  return <span className={classNames(styles.skeleton, styles[variant], className)} aria-hidden="true" style={style} />;
}
