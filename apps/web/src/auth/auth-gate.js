import { useRouter } from 'next/router';
import { useEffect } from 'react';

import styles from './auth-gate.module.css';
import { AUTH_STATUS, useAuth } from './auth-provider.js';

/**
 * Renders `children` (the app shell) only for a signed-in user, or when
 * sign-in is off. While the session loads it shows a status screen; when
 * signed out it sends the browser to `/sign-in?next=<current path>`, and back
 * there after a `401` ends the session.
 */
export function AuthGate({ children }) {
  const { status } = useAuth();
  const router = useRouter();
  const signedOut = status === AUTH_STATUS.SIGNED_OUT;

  useEffect(() => {
    if (signedOut) router.replace({ pathname: '/sign-in', query: { next: router.asPath } });
  }, [signedOut, router]);

  if (status === AUTH_STATUS.SIGNED_IN || status === AUTH_STATUS.DISABLED) return children;
  return <AuthScreenStatus>{signedOut ? 'Redirecting to sign-in…' : 'Loading your workspace…'}</AuthScreenStatus>;
}

/** A centered status line on an empty screen. */
export function AuthScreenStatus({ children }) {
  return (
    <div className={styles.screen}>
      <p role="status" className={styles.status}>
        {children}
      </p>
    </div>
  );
}
