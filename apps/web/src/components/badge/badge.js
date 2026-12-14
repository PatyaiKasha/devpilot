import { classNames } from '../class-names.js';

import styles from './badge.module.css';

/**
 * A compact label for a category, count or state, e.g. a task priority.
 * `tone` picks the color role; the text itself carries the meaning.
 */
export function Badge({ tone = 'neutral', className, children, ...props }) {
  return (
    <span className={classNames(styles.badge, styles[tone], className)} {...props}>
      {children}
    </span>
  );
}
