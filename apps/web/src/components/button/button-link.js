import Link from 'next/link';

import { classNames } from '../class-names.js';

import styles from './button.module.css';

/**
 * A Next.js link that looks like a Button: use it for navigation ("New
 * project"), and Button for actions. `variant` and `size` as Button.
 */
export function ButtonLink({ variant = 'secondary', size = 'md', className, children, ...props }) {
  return (
    <Link className={classNames(styles.button, styles[variant], styles[size], className)} {...props}>
      <span className={styles.label}>{children}</span>
    </Link>
  );
}
