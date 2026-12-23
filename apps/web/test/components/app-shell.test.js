// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';
import { afterEach, describe, expect, it } from 'vitest';

import { AppShell } from '../../src/components/app-shell/app-shell.js';
import { ThemeSwitcher } from '../../src/components/app-shell/theme-switcher.js';
import { breadcrumbsFor, NAVIGATION } from '../../src/navigation/navigation.js';
import { themePreference } from '../../src/preferences/preferences.js';

const root = document.documentElement;

afterEach(() => {
  localStorage.clear();
  root.removeAttribute('data-theme');
  root.removeAttribute('data-sidebar');
});

// Link fills `[param]` segments only with a Pages Router in context, as in
// the app. A minimal router stands in for it.
function testRouter(pathname, query) {
  const noop = () => Promise.resolve(true);
  return {
    pathname,
    query,
    asPath: pathname,
    basePath: '',
    isReady: true,
    isFallback: false,
    isLocaleDomain: false,
    push: noop,
    replace: noop,
    prefetch: noop,
    events: { on() {}, off() {}, emit() {} },
  };
}

function renderShell(pathname, query = {}) {
  return render(
    <RouterContext.Provider value={testRouter(pathname, query)}>
      <AppShell
        navigation={NAVIGATION}
        currentPath={pathname}
        breadcrumbs={breadcrumbsFor(pathname, query)}
        topbarActions={<button type="button">Action</button>}
      >
        <p>Page content</p>
      </AppShell>
    </RouterContext.Provider>,
  );
}

describe('AppShell', () => {
  it('renders the navigation, breadcrumbs, actions and the page in <main>', () => {
    renderShell('/tasks');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Overview',
      'Projects',
      'Tasks',
      'Agents',
      'Runs',
      'AI Models',
      'AI Tools',
      'Knowledge Hub',
    ]);
    expect(within(screen.getByRole('main')).getByText('Page content')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Action' })).toBeTruthy();
  });

  it('starts with a skip link to <main>', () => {
    renderShell('/');
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip.getAttribute('href')).toBe(`#${screen.getByRole('main').id}`);
  });

  it('marks the current page and its section', () => {
    renderShell('/tasks');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Tasks' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Overview' }).hasAttribute('aria-current')).toBe(false);
  });

  it('marks the section item on a nested page', () => {
    renderShell('/projects/[projectId]/tasks', { projectId: 'p1' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Projects' }).getAttribute('aria-current')).toBe('true');
    expect(within(nav).getByRole('link', { name: 'Tasks' }).hasAttribute('aria-current')).toBe(false);
  });

  it('shows breadcrumbs with real links and the current page last', () => {
    renderShell('/projects/[projectId]/settings', { projectId: 'p1' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects');
    expect(within(trail).getByRole('link', { name: 'Project' }).getAttribute('href')).toBe('/projects/p1');
    expect(within(trail).getByText('Settings').getAttribute('aria-current')).toBe('page');
  });

  it('keeps a hostile route parameter inside its path segment', () => {
    renderShell('/projects/[projectId]/tasks', { projectId: '//evil.example/x?y#z' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const href = within(trail).getByRole('link', { name: 'Project' }).getAttribute('href');
    expect(href.startsWith('/projects/')).toBe(true);
    expect(href).toBe(`/projects/${encodeURIComponent('//evil.example/x?y#z')}`);
  });

  it('collapses and expands the sidebar and remembers the choice', async () => {
    const user = userEvent.setup();
    renderShell('/');
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await user.click(toggle);
    expect(root.dataset.sidebar).toBe('collapsed');
    expect(localStorage.getItem('devpilot.sidebar')).toBe('collapsed');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Expand sidebar');
    // Collapsed links keep their names and gain a tooltip.
    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('title')).toBe('Projects');

    await user.click(toggle);
    expect(root.hasAttribute('data-sidebar')).toBe(false);
    expect(localStorage.getItem('devpilot.sidebar')).toBeNull();
    expect(toggle.getAttribute('aria-label')).toBe('Collapse sidebar');
  });

  it('picks up a collapsed state set before render (reload)', () => {
    root.dataset.sidebar = 'collapsed';
    renderShell('/');
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy();
  });
});

describe('ThemeSwitcher', () => {
  function ConnectedSwitcher() {
    const [theme, setTheme] = themePreference.usePreference();
    return <ThemeSwitcher value={theme} onChange={setTheme} />;
  }

  it('is a radio group with System selected by default', () => {
    render(<ConnectedSwitcher />);
    expect(screen.getByRole('group', { name: 'Theme' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'System theme' }).checked).toBe(true);
  });

  it('switches the theme on <html> and stores it', async () => {
    const user = userEvent.setup();
    render(<ConnectedSwitcher />);

    await user.click(screen.getByRole('radio', { name: 'Dark theme' }));
    expect(root.dataset.theme).toBe('dark');
    expect(localStorage.getItem('devpilot.theme')).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Dark theme' }).checked).toBe(true);

    await user.click(screen.getByRole('radio', { name: 'Light theme' }));
    expect(root.dataset.theme).toBe('light');

    await user.click(screen.getByRole('radio', { name: 'System theme' }));
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('devpilot.theme')).toBeNull();
  });
});
