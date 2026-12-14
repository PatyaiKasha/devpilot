import { sidebarPreference } from '../../preferences/preferences.js';

import styles from './app-shell.module.css';
import { Sidebar } from './sidebar.js';
import { Topbar } from './topbar.js';

/**
 * The application frame: a collapsible Sidebar, a Topbar with breadcrumbs and
 * `topbarActions`, and the page in <main>. A "Skip to content" link is the
 * first focusable element. Collapse state is the `sidebar` preference
 * (`data-sidebar` on <html>, kept across reloads).
 *
 * - `navigation`: `[{ label, items: [{ href, label, icon }] }]`
 * - `currentPath`: the page pattern (`router.pathname`) for the active item
 * - `breadcrumbs`: `[{ label, href }]`, the last one being the current page
 */
export function AppShell({ navigation, currentPath, breadcrumbs, topbarActions, children }) {
  const [sidebar, setSidebar] = sidebarPreference.usePreference();
  const collapsed = sidebar === 'collapsed';

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <Sidebar
        navigation={navigation}
        currentPath={currentPath}
        collapsed={collapsed}
        onToggle={() => setSidebar(collapsed ? 'expanded' : 'collapsed')}
      />
      <div className={styles.body}>
        <Topbar breadcrumbs={breadcrumbs} actions={topbarActions} />
        <main id="main-content" tabIndex={-1} className={styles.main}>
          {children}
        </main>
      </div>
    </div>
  );
}
