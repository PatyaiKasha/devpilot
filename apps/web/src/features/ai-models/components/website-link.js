import styles from './catalog.module.css';

/** A website as a short external link ("example.com"), or a dash. */
export function WebsiteLink({ url }) {
  if (!url) return <span className={styles.muted}>—</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {url.replace(/^https?:\/\//i, '').replace(/\/$/, '')}{' '}
      <span className={styles.visuallyHidden}>(opens in a new tab)</span>
    </a>
  );
}
