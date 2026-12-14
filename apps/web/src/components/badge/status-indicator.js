import { classNames } from '../class-names.js';

import styles from './badge.module.css';

/**
 * A colored dot followed by a text label, e.g. a project or task status.
 * The label is always rendered, so the state never relies on color alone.
 */
export function StatusIndicator({ tone = 'neutral', label, className, ...props }) {
  return (
    <span className={classNames(styles.status, className)} {...props}>
      <span className={classNames(styles.dot, styles[tone])} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
