import { AUTH_STATUS, useAuth } from '../../../auth/auth-provider.js';
import { Button } from '../../../components/button/button.js';

/** "Sign out" in the Topbar, with the account email as its description. Hidden unless signed in. */
export function SignOutButton() {
  const { status, email, signOut } = useAuth();
  if (status !== AUTH_STATUS.SIGNED_IN) return null;
  return (
    <Button variant="ghost" size="sm" onClick={() => signOut()} title={email ? `Signed in as ${email}` : undefined}>
      Sign out
    </Button>
  );
}
