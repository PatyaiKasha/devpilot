import { AUTH_STATUS, useAuth } from '../../../auth/auth-provider.js';
import { Button } from '../../../components/button/button.js';
import { useConfirmLeave } from '../../../unsaved-changes/unsaved-changes-provider.js';

/** "Sign out" in the Topbar, with the account email as its description. Hidden unless signed in. Asks before unsaved form input is lost. */
export function SignOutButton() {
  const { status, email, signOut } = useAuth();
  const confirmLeave = useConfirmLeave();
  if (status !== AUTH_STATUS.SIGNED_IN) return null;
  return (
    <Button variant="ghost" size="sm" onClick={() => confirmLeave(signOut)} title={email ? `Signed in as ${email}` : undefined}>
      Sign out
    </Button>
  );
}
