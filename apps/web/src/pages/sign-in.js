import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect } from 'react';

import { AuthScreenStatus } from '../auth/auth-gate.js';
import { AUTH_STATUS, useAuth } from '../auth/auth-provider.js';
import { takeReturnPath } from '../auth/return-path.js';
import { SignInForm } from '../features/auth/components/sign-in-form.js';
import styles from '../features/auth/components/sign-in-page.module.css';

/**
 * `/sign-in` (ADR-002): outside the app shell. A signed-in user, or any user
 * when sign-in is off, goes back to the page the gate remembered, or the
 * Overview.
 */
export default function SignInPage() {
  const { status } = useAuth();
  const router = useRouter();
  const proceed = status === AUTH_STATUS.SIGNED_IN || status === AUTH_STATUS.DISABLED;

  useEffect(() => {
    if (proceed) router.replace(takeReturnPath());
  }, [proceed, router]);

  return (
    <>
      <Head>
        <title>Sign in · DevPilot</title>
      </Head>
      {status === AUTH_STATUS.SIGNED_OUT ? (
        <main className={styles.page}>
          <section className={styles.card} aria-labelledby="sign-in-title">
            <h1 id="sign-in-title" className={styles.title}>
              Sign in to DevPilot
            </h1>
            <p className={styles.description}>Use the account of this workspace.</p>
            <SignInForm />
          </section>
        </main>
      ) : (
        <AuthScreenStatus>{proceed ? 'Opening your workspace…' : 'Loading…'}</AuthScreenStatus>
      )}
    </>
  );
}

/** Rendered without the app shell and without the auth gate. */
SignInPage.publicPage = true;
