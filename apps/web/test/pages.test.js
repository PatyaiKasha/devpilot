// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({
  pathname: '/',
  query: {},
  asPath: '/',
  events: { on: vi.fn(), off: vi.fn() },
  beforePopState: vi.fn(),
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: App } = await import('../src/pages/_app.js');

afterEach(() => {
  router.pathname = '/';
  router.query = {};
});

describe('App shell pages', () => {
  it('renders the 404 page inside the shell without breadcrumbs', async () => {
    router.pathname = '/404';
    const { default: NotFound } = await import('../src/pages/404.js');
    render(<App Component={NotFound} pageProps={{}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to Overview' }).getAttribute('href')).toBe('/');
  });
});
