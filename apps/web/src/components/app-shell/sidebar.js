import Link from 'next/link';
import { useId } from 'react';

import { navItemState } from '../../navigation/navigation.js';
import { IconButton } from '../button/icon-button.js';
import { SidebarIcon } from '../icons/shell-icons.js';

import styles from './sidebar.module.css';

/**
 * Primary navigation. The item for the current page has
 * `aria-current="page"`; on a page below an item (a project's tasks under
 * Projects) the item has `aria-current="true"`. Collapsed, the sidebar shows
 * icons only: labels stay as the links' accessible names and tooltips.
 *
 * The collapsed width comes from `data-sidebar` on <html> (set before the
 * first paint), so CSS, not `collapsed`, decides the layout; `collapsed` sets
 * the toggle's label and state.
 */
export function Sidebar({ navigation, currentPath, collapsed, onToggle }) {
  const navId = useId();

  return (
    <aside className={styles.sidebar}>
      <div className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span className={styles.logo} aria-hidden="true">
            D
          </span>
          <span className={styles.brandName}>DevPilot</span>
        </Link>
        <IconButton
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls={navId}
          size="sm"
          className={styles.toggle}
          onClick={onToggle}
        >
          <SidebarIcon />
        </IconButton>
      </div>
      <nav id={navId} aria-label="Main" className={styles.nav}>
        {navigation.map((group) => (
          <NavGroup key={group.label} group={group} currentPath={currentPath} collapsed={collapsed} />
        ))}
      </nav>
    </aside>
  );
}

function NavGroup({ group, currentPath, collapsed }) {
  const labelId = useId();
  return (
    <div className={styles.group}>
      <div id={labelId} className={styles.groupLabel}>
        {group.label}
      </div>
      <ul role="list" aria-labelledby={labelId} className={styles.list}>
        {group.items.map(({ href, label, icon: Icon }) => {
          const state = navItemState(href, currentPath);
          return (
            <li key={href}>
              <Link
                href={href}
                className={styles.link}
                aria-current={state === 'page' ? 'page' : state === 'section' ? 'true' : undefined}
                title={collapsed ? label : undefined}
              >
                <span className={styles.icon}>
                  <Icon />
                </span>
                <span className={styles.label}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
