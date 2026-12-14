import { classNames } from '../class-names.js';

import styles from './page-header.module.css';

/**
 * The top of a page: optional `breadcrumbs`, the page title (the page's only
 * <h1>), an optional `description` and the page `actions` on the right.
 */
export function PageHeader({ title, description, actions, breadcrumbs, className }) {
  return (
    <header className={classNames(styles.pageHeader, className)}>
      {breadcrumbs ? <div className={styles.breadcrumbs}>{breadcrumbs}</div> : null}
      <div className={styles.row}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
    </header>
  );
}
