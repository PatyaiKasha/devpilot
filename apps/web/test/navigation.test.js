import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { breadcrumbsFor, NAVIGATION, navItemState } from '../src/navigation/navigation.js';

const pagesDir = fileURLToPath(new URL('../src/pages', import.meta.url));

// MVP routes (MVP plan §7) and their page files.
const MVP_ROUTES = [
  '/',
  '/projects',
  '/projects/new',
  '/projects/[projectId]',
  '/projects/[projectId]/tasks',
  '/projects/[projectId]/knowledge',
  '/projects/[projectId]/settings',
  '/tasks',
  '/tools',
  '/models',
  '/agents',
  '/knowledge',
];

// After the MVP: agent executions (ADR-005), the one capability added to the boundary.
const ROUTES = [...MVP_ROUTES, '/runs', '/runs/new', '/runs/[executionId]'];

function pageFileExists(route) {
  const base = route === '/' ? '/index' : route;
  return existsSync(`${pagesDir}${base}.js`) || existsSync(`${pagesDir}${base}/index.js`);
}

describe('NAVIGATION', () => {
  const hrefs = NAVIGATION.flatMap((group) => group.items.map((item) => item.href));

  it('lists only MVP routes and Runs, each once', () => {
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) expect([...MVP_ROUTES, '/runs']).toContain(href);
  });

  it('has a page for every route', () => {
    for (const route of ROUTES) expect(pageFileExists(route), route).toBe(true);
  });

  it('has no page for later modules', () => {
    for (const route of ['/sessions', '/workflows', '/integrations', '/analytics']) {
      expect(pageFileExists(route), route).toBe(false);
    }
  });
});

describe('navItemState', () => {
  it('marks the item of the current page', () => {
    expect(navItemState('/projects', '/projects')).toBe('page');
    expect(navItemState('/', '/')).toBe('page');
  });

  it('marks the section item on pages below it', () => {
    expect(navItemState('/projects', '/projects/[projectId]/tasks')).toBe('section');
    expect(navItemState('/projects', '/projects/new')).toBe('section');
  });

  it('does not match Overview everywhere or a shared prefix', () => {
    expect(navItemState('/', '/projects')).toBeNull();
    expect(navItemState('/tasks', '/projects/[projectId]/tasks')).toBeNull();
    expect(navItemState('/tools', '/toolsets')).toBeNull();
  });
});

describe('breadcrumbsFor', () => {
  it('gives a trail for every route', () => {
    for (const route of ROUTES) expect(breadcrumbsFor(route, { projectId: 'p' }).length, route).toBeGreaterThan(0);
  });

  it('passes route parameters as Link query objects, nothing else from the query', () => {
    expect(breadcrumbsFor('/projects/[projectId]/tasks', { projectId: 'p1', tab: 'x' })).toEqual([
      { label: 'Projects', href: { pathname: '/projects', query: {} } },
      { label: 'Project', href: { pathname: '/projects/[projectId]', query: { projectId: 'p1' } } },
      { label: 'Tasks', href: { pathname: '/projects/[projectId]/tasks', query: { projectId: 'p1' } } },
    ]);
  });

  it('puts the document pages under the Knowledge Hub', () => {
    expect(breadcrumbsFor('/knowledge/[documentId]', { documentId: 'd1' })).toEqual([
      { label: 'Knowledge Hub', href: { pathname: '/knowledge', query: {} } },
      { label: 'Document', href: { pathname: '/knowledge/[documentId]', query: { documentId: 'd1' } } },
    ]);
    expect(breadcrumbsFor('/knowledge/new').map((crumb) => crumb.label)).toEqual(['Knowledge Hub', 'New document']);
    expect(navItemState('/knowledge', '/knowledge/[documentId]')).toBe('section');
  });

  it('puts the profile pages under Agents', () => {
    expect(breadcrumbsFor('/agents/[profileId]', { profileId: 'a1' })).toEqual([
      { label: 'Agents', href: { pathname: '/agents', query: {} } },
      { label: 'Profile', href: { pathname: '/agents/[profileId]', query: { profileId: 'a1' } } },
    ]);
    expect(breadcrumbsFor('/agents/new').map((crumb) => crumb.label)).toEqual(['Agents', 'New profile']);
    expect(navItemState('/agents', '/agents/[profileId]')).toBe('section');
  });

  it('gives an empty trail for unknown pages', () => {
    expect(breadcrumbsFor('/404')).toEqual([]);
  });
});
