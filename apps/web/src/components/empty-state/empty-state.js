import { classNames } from '../class-names.js';

import styles from './empty-state.module.css';

/**
 * Explains why a list or page has nothing to show and what to do next.
 * `icon` is decorative; `action` is usually a Button; `headingLevel`
 * (default 2) keeps the document outline correct.
 */
export function EmptyState({ icon, title, description, action, headingLevel = 2, className, ...props }) {
  const Heading = `h${headingLevel}`;
  return (
    <div className={classNames(styles.emptyState, className)} {...props}>
      {icon ? (
        <div className={styles.icon} aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <Heading className={styles.title}>{title}</Heading>
      {description ? <p className={styles.description}>{description}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
