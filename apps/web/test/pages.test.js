// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ pathname: '/', query: {}, asPath: '/' }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: App } = await import('../src/pages/_app.js');

// Every MVP route (MVP plan §7) with its page module.
const PAGES = [
  ['/', () => import('../src/pages/index.js'), 'Overview'],
  ['/projects', () => import('../src/pages/projects/index.js'), 'Projects'],
  ['/projects/new', () => import('../src/pages/projects/new.js'), 'New project'],
  ['/projects/[projectId]', () => import('../src/pages/projects/[projectId]/index.js'), 'Project'],
  ['/projects/[projectId]/tasks', () => import('../src/pages/projects/[projectId]/tasks.js'), 'Project tasks'],
  [
    '/projects/[projectId]/knowledge',
    () => import('../src/pages/projects/[projectId]/knowledge.js'),
    'Project knowledge',
  ],
  [
    '/projects/[projectId]/settings',
    () => import('../src/pages/projects/[projectId]/settings.js'),
    'Project settings',
  ],
  ['/tasks', () => import('../src/pages/tasks.js'), 'Tasks'],
  ['/tools', () => import('../src/pages/tools.js'), 'AI Tools'],
  ['/models', () => import('../src/pages/models.js'), 'AI Models'],
  ['/agents', () => import('../src/pages/agents.js'), 'Agents'],
  ['/knowledge', () => import('../src/pages/knowledge.js'), 'Knowledge Hub'],
];

afterEach(() => {
  router.pathname = '/';
  router.query = {};
});

describe('MVP routes', () => {
  it.each(PAGES)('%s renders an empty state inside the shell', async (pathname, load, title) => {
    router.pathname = pathname;
    router.query = pathname.includes('[projectId]') ? { projectId: 'p1' } : {};
    const { default: Page } = await load();
    render(<App Component={Page} pageProps={{}} />);

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(within(main).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    // No actions: a feature that is not built must not look like it works.
    expect(within(main).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Theme' })).toBeTruthy();
  });

  it('renders the 404 page inside the shell without breadcrumbs', async () => {
    router.pathname = '/404';
    const { default: NotFound } = await import('../src/pages/404.js');
    render(<App Component={NotFound} pageProps={{}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to Overview' }).getAttribute('href')).toBe('/');
  });
});
