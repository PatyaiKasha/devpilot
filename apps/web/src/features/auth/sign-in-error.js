/**
 * The message for a failed sign-in. Wrong credentials get one message,
 * whichever of the two was wrong; Supabase error texts are never shown.
 */
export function signInErrorMessage(error) {
  const status = error?.status;
  if (status === 429) return 'Too many sign-in attempts. Wait a minute and try again.';
  if (error?.code === 'invalid_credentials' || status === 400 || status === 401 || status === 422) {
    return 'The email or password is incorrect.';
  }
  return 'Sign-in failed. Check your connection and try again.';
}
