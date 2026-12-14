import Link from 'next/link';

import styles from './topbar.module.css';

/**
 * The bar above the page: breadcrumbs (`[{ label, href }]`, `href` as Link
 * takes it; the last one is the current page and is not a link) and global `actions` on the right.
 */
export function Topbar({ breadcrumbs = [], actions }) {
  return (
    <header className={styles.topbar}>
      {breadcrumbs.length > 0 ? (
        <nav aria-label="Breadcrumb" className={styles.breadcrumbs}>
          <ol role="list" className={styles.trail}>
            {breadcrumbs.map(({ label, href }, index) => (
              <li key={label} className={styles.crumb}>
                {index === breadcrumbs.length - 1 ? (
                  <span aria-current="page" className={styles.current}>
                    {label}
                  </span>
                ) : (
                  <Link href={href} className={styles.link}>
                    {label}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : (
        <span />
      )}
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
