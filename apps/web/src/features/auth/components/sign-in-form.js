import { useState } from 'react';

import { useAuth } from '../../../auth/auth-provider.js';
import { Button } from '../../../components/button/button.js';
import { Input } from '../../../components/form/input.js';
import { signInErrorMessage } from '../sign-in-error.js';

import styles from './sign-in-form.module.css';

/**
 * Email and password sign-in (ADR-002). There is no signup or password reset
 * in the app: the single account is managed in Supabase (D-013). On success
 * the session changes and the sign-in page moves on.
 */
export function SignInForm() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await signIn({ email: email.trim(), password });
    } catch (caught) {
      setError(signInErrorMessage(caught));
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="username"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <Input
        label="Password"
        type="password"
        name="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={submitting} className={styles.submit}>
        Sign in
      </Button>
    </form>
  );
}
