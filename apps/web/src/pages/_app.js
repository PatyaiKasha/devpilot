import '../styles/tokens.css';
import '../styles/globals.css';

import { useRouter } from 'next/router';

import { AuthGate } from '../auth/auth-gate.js';
import { AuthProvider } from '../auth/auth-provider.js';
import { AppShell } from '../components/app-shell/app-shell.js';
import { ThemeSwitcher } from '../components/app-shell/theme-switcher.js';
import { ToastProvider } from '../components/toast/toast-provider.js';
import { SignOutButton } from '../features/auth/components/sign-out-button.js';
import { GlobalSearch } from '../features/search/components/global-search.js';
import { breadcrumbsFor, NAVIGATION } from '../navigation/navigation.js';
import { themePreference } from '../preferences/preferences.js';
import { UnsavedChangesProvider } from '../unsaved-changes/unsaved-changes-provider.js';

/**
 * Every page renders inside the AuthProvider. Pages marked `publicPage`
 * (sign-in) render alone; all others need a session (AuthGate) and render in
 * the app shell. `authClient` overrides the Supabase client (tests).
 */
export default function App({ Component, pageProps, authClient }) {
  const router = useRouter();
  const [theme, setTheme] = themePreference.usePreference();

  return (
    <AuthProvider client={authClient}>
      <ToastProvider>
        <UnsavedChangesProvider>
          {Component.publicPage ? (
            <Component {...pageProps} />
          ) : (
            <AuthGate>
              <AppShell
                navigation={NAVIGATION}
                currentPath={router.pathname}
                breadcrumbs={breadcrumbsFor(router.pathname, router.query)}
                topbarActions={
                  <>
                    <GlobalSearch />
                    <ThemeSwitcher value={theme} onChange={setTheme} />
                    <SignOutButton />
                  </>
                }
              >
                <Component {...pageProps} />
              </AppShell>
            </AuthGate>
          )}
        </UnsavedChangesProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
