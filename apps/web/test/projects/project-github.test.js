// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';

import { createFakeProjectsApi, makeGitHubData, makeProject } from './fake-projects-api.js';

const router = vi.hoisted(() => ({ pathname: '/projects/[projectId]', query: {}, asPath: '/', isReady: true }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: ProjectOverviewPage } = await import('../../src/pages/projects/[projectId]/index.js');

const REPOSITORY = 'https://github.com/example/devpilot';
const updatedAt = '2026-12-24T09:00:00Z';
const SHA = '0123456789abcdef0123456789abcdef01234567';

function open({ repositoryUrl = REPOSITORY, github, prepare } = {}) {
  const project = makeProject({ name: 'Alpha', repositoryUrl });
  const api = createFakeProjectsApi([project], { github });
  prepare?.(api);
  vi.stubGlobal('fetch', api.fetch);
  router.query = { projectId: project.id };
  render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <ProjectOverviewPage />
      </ToastProvider>
    </RouterContext.Provider>,
  );
  return { api, requests: () => api.requests.filter(({ path }) => path.endsWith('/github')) };
}

const findPanel = () => screen.findByRole('region', { name: 'GitHub' });

afterEach(() => vi.unstubAllGlobals());

describe('GitHub panel', () => {
  it('shows pull requests, issues and commits with safe links to GitHub', async () => {
    const issue = { number: 3, title: '<b>Bug</b>', url: `${REPOSITORY}/issues/3`, author: null, updatedAt };
    open({
      github: makeGitHubData({
        repository: { fullName: 'example/devpilot', url: REPOSITORY, isPrivate: true },
        pullRequests: { items: [{ number: 7, title: 'Panel', url: `${REPOSITORY}/pull/7`, author: 'octocat', updatedAt, isDraft: true }], hasMore: false },
        issues: { items: [issue], hasMore: true },
        commits: { items: [{ sha: SHA, title: 'feat: panel', url: `${REPOSITORY}/commit/${SHA}`, author: 'Mona', committedAt: null }], hasMore: false },
      }),
    });
    const panel = within(await findPanel());

    const pulls = within(await panel.findByRole('list', { name: 'Open pull requests' }));
    const link = pulls.getByRole('link', { name: '#7 Panel' });
    expect(link.getAttribute('href')).toBe(`${REPOSITORY}/pull/7`);
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(pulls.getByText('Draft')).toBeTruthy();
    expect(pulls.getByText('octocat')).toBeTruthy();

    // Text from GitHub stays text.
    expect(panel.getByRole('link', { name: '#3 <b>Bug</b>' })).toBeTruthy();
    expect(panel.getByRole('link', { name: 'Open issues on GitHub' }).getAttribute('href')).toBe(`${REPOSITORY}/issues`);
    expect(panel.queryByRole('link', { name: 'Open pull requests on GitHub' })).toBeNull();
    expect(panel.getByRole('link', { name: '0123456 feat: panel' })).toBeTruthy();
    expect(panel.getByText('Private')).toBeTruthy();
    expect(panel.getByText(/^Loaded from GitHub/)).toBeTruthy();
  });

  it('tells an empty list from one that GitHub does not give', async () => {
    open({ github: makeGitHubData({ issues: null, commits: { items: [], hasMore: true } }) });
    const panel = within(await findPanel());
    expect(await panel.findByText('None.')).toBeTruthy();
    expect(panel.getByText(/^Not available/)).toBeTruthy();
    expect(panel.getByText('None among the latest entries.')).toBeTruthy();
  });

  it('loads again with Refresh', async () => {
    const { requests } = open();
    const panel = within(await findPanel());
    await panel.findByText(/^Loaded from GitHub/);
    await userEvent.click(panel.getByRole('button', { name: 'Refresh GitHub data' }));
    await panel.findByText(/^Loaded from GitHub/);
    expect(requests()).toHaveLength(2);
  });

  it('keeps a failure inside the panel and can try again', async () => {
    open({ prepare: (api) => api.failNext('GET', /\/github$/, { status: 503, code: 'GITHUB_RATE_LIMITED' }) });
    const panel = within(await findPanel());
    expect((await panel.findByRole('alert')).textContent).toContain(ERROR_CODE_MESSAGES.GITHUB_RATE_LIMITED);
    expect(screen.getByRole('heading', { level: 1, name: 'Alpha' })).toBeTruthy();
    await userEvent.click(panel.getByRole('button', { name: 'Try again' }));
    expect(await panel.findByText(/^Loaded from GitHub/)).toBeTruthy();
  });

  it.each([null, 'https://example.com/example/devpilot'])('is absent for the address %s', async (repositoryUrl) => {
    const { requests } = open({ repositoryUrl });
    await screen.findByRole('heading', { level: 1, name: 'Alpha' });
    expect(screen.queryByRole('region', { name: 'GitHub' })).toBeNull();
    expect(requests()).toHaveLength(0);
  });
});
