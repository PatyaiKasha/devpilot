import '../styles/tokens.css';
import '../styles/globals.css';

import { useRouter } from 'next/router';

import { AppShell } from '../components/app-shell/app-shell.js';
import { ThemeSwitcher } from '../components/app-shell/theme-switcher.js';
import { ToastProvider } from '../components/toast/toast-provider.js';
import { GlobalSearch } from '../features/search/components/global-search.js';
import { breadcrumbsFor, NAVIGATION } from '../navigation/navigation.js';
import { themePreference } from '../preferences/preferences.js';

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [theme, setTheme] = themePreference.usePreference();

  return (
    <ToastProvider>
      <AppShell
        navigation={NAVIGATION}
        currentPath={router.pathname}
        breadcrumbs={breadcrumbsFor(router.pathname, router.query)}
        topbarActions={
          <>
            <GlobalSearch />
            <ThemeSwitcher value={theme} onChange={setTheme} />
          </>
        }
      >
        <Component {...pageProps} />
      </AppShell>
    </ToastProvider>
  );
}
