import Head from 'next/head';

import styles from '../styles/home-page.module.css';

// Placeholder home page. The application shell (AppShell, Sidebar, Topbar)
// and the MVP routes arrive with the S0 web shell issues.
export default function HomePage() {
  return (
    <>
      <Head>
        <title>DevPilot</title>
      </Head>
      <main className={styles.page}>
        <h1 className={styles.title}>DevPilot</h1>
        <p className={styles.lead}>Personal AI development workspace.</p>
      </main>
    </>
  );
}
