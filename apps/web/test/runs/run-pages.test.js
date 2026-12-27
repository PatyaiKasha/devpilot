// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { POLL_MS } from '../../src/features/runs/use-run.js';
import { WORKER_POLL_MS } from '../../src/features/runs/use-worker-state.js';
import { makeProfile } from '../agent-profiles/fake-agent-profiles-api.js';
import { makeProject } from '../projects/fake-projects-api.js';
import { makeTask } from '../tasks/fake-tasks-api.js';

import { createFakeRunsApi, makeCommit, makeRun } from './fake-runs-api.js';

const router = vi.hoisted(() => ({ pathname: '/runs', query: {}, asPath: '/runs', isReady: true, push: null, replace: null }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: RunsPage } = await import('../../src/pages/runs/index.js');
const { default: NewRunPage } = await import('../../src/pages/runs/new.js');
const { default: RunPage } = await import('../../src/pages/runs/[executionId].js');

let api;

function renderPage(Page, query = {}) {
  router.query = query;
  return render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </RouterContext.Provider>,
  );
}

function serve(data) {
  api = createFakeRunsApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

const requestsTo = (method, path) =>
  api.requests.filter((r) => r.method === method && (path instanceof RegExp ? path.test(r.path) : r.path === path));

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Runs list', () => {
  it('shows status, project, profile and duration, and opens a run by its date', async () => {
    const done = makeRun({ status: 'completed', startedAt: '2026-12-23T10:00:00.000Z', finishedAt: '2026-12-23T10:02:05.000Z' });
    serve({ runs: [done, makeRun({ status: 'running', cancelRequestedAt: '2026-12-23T10:00:00.000Z', projectName: 'Other' })] });
    renderPage(RunsPage);

    const table = await screen.findByRole('table', { name: 'Runs' });
    const [cancelling, completed] = within(table).getAllByRole('row').slice(1);
    expect(within(cancelling).getByText('Cancelling')).toBeTruthy();
    expect(within(cancelling).getByText('Other')).toBeTruthy();
    expect(within(completed).getByText('Completed')).toBeTruthy();
    expect(within(completed).getByText('Writer')).toBeTruthy();
    expect(within(completed).getByText('2 min 5 s')).toBeTruthy();
    expect(within(completed).getByRole('link').getAttribute('href')).toBe(`/runs/${done.id}`);
  });

  it('sends the filters of the address and keeps changes there', async () => {
    const profile = makeProfile({ name: 'Writer' });
    const project = makeProject({ name: 'App' });
    const task = makeTask({ title: 'Typos' });
    serve({ profiles: [profile], projects: [project], tasks: [task] });
    const user = userEvent.setup();
    renderPage(RunsPage, { status: 'failed', taskId: task.id, page: '2' });

    expect(await screen.findByRole('heading', { name: 'No runs match these filters' })).toBeTruthy();
    expect(await screen.findByText('Only runs for the task “Typos”.')).toBeTruthy();
    expect(requestsTo('GET', '/executions')[0].query).toMatchObject({ status: 'failed', taskId: task.id, page: '2' });

    await screen.findByRole('option', { name: 'App' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Project' }), 'App');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/runs', query: { status: 'failed', taskId: task.id, projectId: project.id } },
      undefined,
      { shallow: true, scroll: false },
    );
  });

  it('has an empty state and an error state', async () => {
    serve();
    api.failNext('GET', /^\/executions$/, { status: 500, code: 'INTERNAL_ERROR' });
    const user = userEvent.setup();
    renderPage(RunsPage);
    expect(await screen.findByRole('heading', { name: 'Could not load runs' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'No runs yet' })).toBeTruthy();
  });
});

describe('Without a worker', () => {
  const WARNING = /The worker is not running/;
  const workerRequests = () => requestsTo('GET', '/executions/worker').length;
  const failWorker = () => api.failNext('GET', /^\/executions\/worker$/, { status: 500, code: 'INTERNAL_ERROR' });
  const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
  const requested = () =>
    makeRun({
      status: 'completed',
      changedFiles: [{ path: 'a', change: 'modified', ignored: false }],
      commit: makeCommit('requested', { message: 'Fix', requestedAt: '2026-12-23T12:00:00.000Z' }),
    });
  const formData = () => ({ projects: [makeProject({ localPath: '/work/app' })], profiles: [makeProfile()] });

  beforeEach(() => vi.useFakeTimers());

  it.each([
    ['the list', RunsPage, () => ({})],
    ['the form', NewRunPage, formData],
  ])('%s warns, and Refresh or a return to the window reads the state again', async (_name, Page, data) => {
    serve({ ...data(), worker: { running: false } });
    renderPage(Page);
    await tick();
    expect(screen.getByText(WARNING).closest('p').textContent).toMatch(/wait in the queue.*pnpm local:start/);
    // These pages do not poll.
    await tick(WORKER_POLL_MS * 5);
    expect(workerRequests()).toBe(1);

    api.worker.running = true;
    const refresh = screen.queryByRole('button', { name: 'Refresh' });
    if (refresh) fireEvent.click(refresh);
    else fireEvent.focus(window);
    await tick();
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(workerRequests()).toBe(2);
  });

  it('a run can still be started', async () => {
    serve({ ...formData(), worker: { running: false } });
    renderPage(NewRunPage);
    await tick();
    expect(screen.getByText(WARNING)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start run' }).disabled).toBe(false);
  });

  it.each([
    ['the list', RunsPage, () => ({})],
    ['the form', NewRunPage, formData],
  ])('%s says nothing while the worker runs, or when its state cannot be read', async (_name, Page, data) => {
    serve(data());
    renderPage(Page);
    await tick();
    expect(screen.queryByText(WARNING)).toBeNull();
    failWorker();
    fireEvent.focus(window);
    await tick();
    expect(workerRequests()).toBe(2);
    expect(screen.queryByText(WARNING)).toBeNull();
  });

  it.each([
    ['a queued run', () => makeRun()],
    ['a commit that waits', requested],
  ])('%s says so until the worker starts, without a reload', async (_name, makeWaiting) => {
    const run = makeWaiting();
    serve({ runs: [run], worker: { running: false } });
    renderPage(RunPage, { executionId: run.id });
    await tick();
    expect(screen.getByText(WARNING).closest('p').textContent).toMatch(/waits\..*pnpm local:start.*24 hours/);
    expect(screen.queryByText(/may not be running/)).toBeNull();

    api.worker.running = true;
    await tick(WORKER_POLL_MS);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.getByText(/Waiting for the worker/).textContent).not.toMatch(/local:start/);

    // An unknown state is not a stopped worker.
    failWorker();
    await tick(WORKER_POLL_MS);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.getByText(/the worker may not be running/).textContent).toMatch(/pnpm local:start.*24 hours/);
  });

  it('nobody asks for the worker once nothing waits, or after the page is left', async () => {
    const run = makeRun();
    serve({ runs: [run], worker: { running: false } });
    const { unmount } = renderPage(RunPage, { executionId: run.id });
    await tick();
    api.advance(run, { status: 'running' });
    await tick(POLL_MS);
    const asked = workerRequests();
    await tick(WORKER_POLL_MS * 5);
    expect(workerRequests()).toBe(asked);
    unmount();

    serve({ runs: [makeRun({ status: 'queued', id: run.id })] });
    const second = renderPage(RunPage, { executionId: run.id });
    await tick();
    second.unmount();
    await tick(WORKER_POLL_MS * 5);
    expect(workerRequests()).toBe(1);
  });
});

describe('New run', () => {
  const field = (name) => screen.getByRole('combobox', { name });
  const optionsOf = (name) => within(field(name)).getAllByRole('option').map((option) => option.textContent);

  function data() {
    const app = makeProject({ name: 'App', localPath: '/work/app' });
    const other = makeProject({ name: 'Other', localPath: '/work/other' });
    const bare = makeProject({ name: 'Bare' });
    const old = makeProject({ name: 'Old', status: 'archived' });
    const writer = makeProfile({ name: 'Writer' });
    const off = makeProfile({ name: 'Off', isEnabled: false });
    const typos = makeTask({ title: 'Typos', projectId: app.id });
    const global = makeTask({ title: 'Global' });
    const done = makeTask({ title: 'Done already', projectId: app.id, status: 'done' });
    serve({ projects: [app, other, bare, old], profiles: [writer, off], tasks: [typos, global, done] });
    return { app, other, bare, old, writer, off, typos, global };
  }

  it('fills in the linked records, says what happens, and opens the run it created', async () => {
    const { app, writer, typos } = data();
    const user = userEvent.setup();
    renderPage(NewRunPage, { projectId: app.id, agentProfileId: writer.id, taskId: typos.id });

    await screen.findByRole('option', { name: 'Typos' });
    expect([field(/^Project/).value, field(/^Agent profile/).value, field(/^Task/).value]).toEqual([app.id, writer.id, typos.id]);
    const before = screen.getByRole('region', { name: 'Before you start' });
    expect(before.textContent).toMatch(/no uncommitted changes/);
    expect(before.textContent).toMatch(/changes files in that folder at once/);
    expect(before.textContent).toMatch(/sent to Anthropic/);

    await user.type(screen.getByRole('textbox', { name: /^Request/ }), 'Fix them.');
    await user.click(screen.getByRole('button', { name: 'Start run' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(requestsTo('POST', '/executions').map((r) => r.body)).toEqual([
      { projectId: app.id, agentProfileId: writer.id, taskId: typos.id, prompt: 'Fix them.', agents: [], timeoutSeconds: 900 },
    ]);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/runs/[executionId]', query: { executionId: api.runs[0].id } });
  });

  it('offers active projects, enabled profiles, and the open tasks that fit the project', async () => {
    const { app } = data();
    const user = userEvent.setup();
    renderPage(NewRunPage);
    await screen.findByRole('button', { name: 'Start run' });
    expect(optionsOf(/^Project/)).toEqual(['Choose a project', 'App', 'Bare', 'Other']);
    expect(optionsOf(/^Agent profile/)).toEqual(['Choose a profile', 'Writer']);
    expect(field(/^Task/).disabled).toBe(true);

    await user.selectOptions(field(/^Project/), app.id);
    await screen.findByRole('option', { name: 'Typos' });
    expect(optionsOf(/^Task/)).toEqual(['No task', 'Typos', 'Global (no project)']);

    // A task of the old project goes away with it.
    await user.selectOptions(field(/^Task/), 'Typos');
    await user.selectOptions(field(/^Project/), 'Other');
    expect(field(/^Task/).value).toBe('');
  });

  it('explains a project without a folder, and does not send the run', async () => {
    const { bare, writer } = data();
    const user = userEvent.setup();
    renderPage(NewRunPage, { projectId: bare.id, agentProfileId: writer.id });
    const link = await screen.findByRole('link', { name: 'project settings' });
    expect(link.getAttribute('href')).toBe(`/projects/${bare.id}/settings`);
    await user.type(screen.getByRole('textbox', { name: /^Request/ }), 'x');
    await user.click(screen.getByRole('button', { name: 'Start run' }));
    expect(field(/^Project/).getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field(/^Project/));
    expect(requestsTo('POST', '/executions')).toEqual([]);
  });

  it('says when a linked project or profile cannot be used', async () => {
    const { old, off } = data();
    renderPage(NewRunPage, { projectId: old.id, agentProfileId: off.id });
    expect(await screen.findByText(/linked project is archived/)).toBeTruthy();
    expect(screen.getByText(/linked profile is disabled/)).toBeTruthy();
    expect([field(/^Project/).value, field(/^Agent profile/).value]).toEqual(['', '']);
  });

  it('shows a refusal of the API on its field, and any other failure above the buttons', async () => {
    const { app, writer } = data();
    const user = userEvent.setup();
    renderPage(NewRunPage, { projectId: app.id, agentProfileId: writer.id });
    await user.type(await screen.findByRole('textbox', { name: /^Request/ }), 'x');
    const submit = screen.getByRole('button', { name: 'Start run' });

    api.failNext('POST', /^\/executions$/, { status: 422, code: 'AGENT_PROFILE_DISABLED' });
    await user.click(submit);
    expect(await screen.findByText('The agent profile is disabled. Enable it first.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field(/^Agent profile/)));

    api.failNext('POST', /^\/executions$/, { status: 500, code: 'INTERNAL_ERROR' });
    await user.click(submit);
    expect(await screen.findByRole('heading', { name: 'The run was not started' })).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  describe('with other agents', () => {
    const group = () => screen.getByRole('group', { name: 'Other agents' });
    const box = (name) => within(group()).getByRole('checkbox', { name });
    const names = () => within(group()).getAllByRole('checkbox').map((item) => item.labels[0].textContent);
    const minutes = () => screen.getByRole('textbox', { name: /^Time limit/ });
    const before = () => screen.getByRole('region', { name: 'Before you start' }).textContent;
    const start = () => screen.getByRole('button', { name: 'Start run' });
    const sent = () => requestsTo('POST', '/executions').map((r) => r.body);

    /** The form with `count` profiles, "P1" being the agent of the run. */
    async function openForm(count, query = {}) {
      const project = makeProject({ name: 'App', localPath: '/work/app' });
      const profiles = Array.from({ length: count }, (_, index) => makeProfile({ name: `P${index + 1}`, role: `role ${index + 1}` }));
      const off = makeProfile({ name: 'Off', isEnabled: false });
      serve({ projects: [project], profiles: [...profiles, off] });
      const queryOf = typeof query === 'function' ? query({ profiles, off }) : query;
      renderPage(NewRunPage, { projectId: project.id, agentProfileId: profiles[0].id, ...queryOf });
      const user = userEvent.setup();
      await user.type(await screen.findByRole('textbox', { name: /^Request/ }), 'x');
      return { user, profiles, off };
    }

    it('sends exactly the agents that were chosen, read only unless ticked', async () => {
      const { user, profiles } = await openForm(4);
      expect(names()).toEqual(['P2', 'P3', 'P4']);
      expect(box('P2').getAttribute('aria-describedby')).toBeTruthy();
      expect(within(group()).getByText('role 2')).toBeTruthy();
      await user.click(box('P2'));
      await user.click(box('P3'));
      await user.click(box('P4'));
      expect(box('Can edit files (P3)').checked).toBe(false);
      await user.click(box('Can edit files (P3)'));
      await user.click(box('P2'));
      expect(names()).toEqual(['P2', 'P3', 'Can edit files (P3)', 'P4', 'Can edit files (P4)']);
      await user.click(start());
      await waitFor(() => expect(sent()).toHaveLength(1));
      expect(sent()[0]).toMatchObject({
        agentProfileId: profiles[0].id,
        agents: [{ agentProfileId: profiles[2].id, canEdit: true }, { agentProfileId: profiles[3].id, canEdit: false }],
        timeoutSeconds: 1800,
      });
    });

    it('stops at six and says why', async () => {
      const { user } = await openForm(8);
      for (const name of ['P2', 'P3', 'P4', 'P5', 'P6']) await user.click(box(name));
      expect(box('P8').disabled).toBe(false);
      expect(screen.queryByText(/most a run can have/)).toBeNull();
      await user.click(box('P7'));
      expect([box('P7').disabled, box('P8').disabled]).toEqual([false, true]);
      expect(within(group()).getByRole('status').textContent).toMatch(/6 agents are added, which is the most/);
      await user.click(box('P2'));
      expect(box('P8').disabled).toBe(false);
    });

    it('takes the agent of the run out of the others, and says so', async () => {
      const { user } = await openForm(3);
      await user.click(box('P2'));
      await user.selectOptions(field(/^Agent profile/), 'P3');
      expect(names()).toEqual(['P1', 'P2', 'Can edit files (P2)']);
      expect(within(group()).getByRole('status').textContent).toBe('');
      await user.selectOptions(field(/^Agent profile/), 'P2');
      expect(names()).toEqual(['P1', 'P3']);
      expect(within(group()).getByRole('status').textContent).toMatch(/P2 is now the agent of the run/);
      expect(minutes().value).toBe('15');
    });

    it('changes the time limit with the first and the last agent, until the owner edits it', async () => {
      const { user } = await openForm(3);
      expect(minutes().value).toBe('15');
      await user.click(box('P2'));
      await user.click(box('P3'));
      expect(minutes().value).toBe('30');
      await user.click(box('P2'));
      expect(minutes().value).toBe('30');
      await user.click(box('P3'));
      expect(minutes().value).toBe('15');
      await user.clear(minutes());
      await user.type(minutes(), '20');
      await user.click(box('P2'));
      expect(minutes().value).toBe('20');
      await user.click(box('P2'));
      expect(minutes().value).toBe('20');
    });

    it('says what such a run does, and that it changes nothing when nobody can edit', async () => {
      const { user } = await openForm(3);
      expect(before()).toMatch(/The agent changes files/);
      await user.click(box('P2'));
      expect(before()).toMatch(/cannot change files itself.*this run will change nothing.*plan limit/);
      expect(before()).not.toMatch(/The agent changes files/);
      await user.click(box('Can edit files (P2)'));
      expect(before()).not.toMatch(/will change nothing|others can only read/);
      await user.click(box('P3'));
      expect(before()).toMatch(/others can only read.*limits an agent, not the run/);
    });

    it('marks the added agent that the API does not know, until it is unticked', async () => {
      const { user } = await openForm(3);
      await user.click(box('P2'));
      await user.click(box('P3'));
      api.failNext('POST', /^\/executions$/, {
        status: 422, code: 'INVALID_REFERENCE', details: [{ field: 'agents.1.agentProfileId', code: 'not_found', message: 'x' }],
      });
      await user.click(start());
      expect(await within(group()).findByText('An added agent no longer exists. Untick it.')).toBeTruthy();
      expect([box('P2'), box('P3')].map((item) => item.getAttribute('aria-invalid'))).toEqual([null, 'true']);
      await waitFor(() => expect(document.activeElement).toBe(box('P3')));
      await user.click(box('P2'));
      expect(box('P3').getAttribute('aria-invalid')).toBe('true');
      await user.click(box('P3'));
      expect(within(group()).queryByText(/no longer exists/)).toBeNull();
    });

    it('does not blame one profile when any of them can be the disabled one', async () => {
      const { user } = await openForm(2);
      await user.click(box('P2'));
      api.failNext('POST', /^\/executions$/, { status: 422, code: 'AGENT_PROFILE_DISABLED' });
      await user.click(start());
      expect(await screen.findAllByText(/The agent profile of the run or one of the other agents is disabled/)).toHaveLength(2);
      await user.click(box('P2'));
      expect(screen.queryByText(/is disabled/)).toBeNull();
    });

    it('starts with the agents of the link, and says which kind was left out', async () => {
      const { profiles } = await openForm(3, ({ profiles: [, second, third], off }) => ({
        agents: `${second.id}:edit,${off.id}:read,${third.id}:read`,
      }));
      expect(profiles).toHaveLength(3);
      expect([box('P2').checked, box('Can edit files (P2)').checked]).toEqual([true, true]);
      expect([box('P3').checked, box('Can edit files (P3)').checked]).toEqual([true, false]);
      expect(minutes().value).toBe('30');
      expect(screen.getByText(/linked other agents are disabled or do not exist/)).toBeTruthy();
    });
  });

  it('says what is missing when no run can be started', async () => {
    serve({ projects: [makeProject()], profiles: [makeProfile({ isEnabled: false })] });
    renderPage(NewRunPage);
    expect(await screen.findByRole('heading', { name: 'No enabled agent profiles' })).toBeTruthy();
  });
});

describe('Run page', () => {
  const open = (run) => renderPage(RunPage, { executionId: run.id });
  const polls = () => requestsTo('GET', /\/events$/);
  const status = () => within(screen.getByRole('region', { name: 'Status' })).getByRole('status').textContent;
  const tick = (ms = POLL_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
  const withClock = () => vi.useFakeTimers();
  /** A click under fake timers, where user-event would wait for real ones. A browser focuses the button too. */
  const press = async (button) => {
    button.focus();
    fireEvent.click(button);
    await tick(0);
  };

  it('follows a run from the queue to its review, then stops asking', async () => {
    withClock();
    const run = makeRun();
    serve({ runs: [run], diffs: { [run.id]: { diff: 'diff --git a/a b/a\n@@ -1 +1 @@\n-old\n+new\n', truncated: false } } });
    open(run);
    await tick(0);
    expect(status()).toBe('Queued');
    expect(screen.getByText(/Waiting for the worker/).textContent).toMatch(/24 hours/);

    api.advance(run, { status: 'running', model: 'claude-fake' });
    api.addEvents(run, [
      { type: 'message', text: 'Working on it.' },
      { type: 'tool_used', tool: 'edit', path: 'a', succeeded: true },
      { type: 'action_denied', tool: 'read', path: '.env' },
      { type: 'action_denied', tool: 'write', path: null },
    ]);
    await tick();
    expect(status()).toBe('Running');
    expect(screen.getByText('claude-fake')).toBeTruthy();
    const events = within(screen.getByRole('region', { name: 'Events' }));
    expect(events.getAllByRole('listitem').map((item) => item.lastChild.textContent)).toEqual([
      'Running',
      'Working on it.',
      'Edited a',
      'Denied: read .env',
      'Denied: write (outside the project, or no single file)',
    ]);
    // A run with one agent has no groups and does not speak of others.
    expect(events.queryByRole('group')).toBeNull();
    expect(events.queryByText(/another agent/)).toBeNull();
    expect(screen.queryByText('Other agents')).toBeNull();
    expect(requestsTo('GET', /\/diff$/)).toEqual([]);

    api.advance(run, { status: 'completed', result: 'Done.', changedFiles: [{ path: 'a', change: 'modified', ignored: false }] });
    await tick();
    expect(status()).toBe('Completed');
    expect(within(screen.getByRole('region', { name: 'Result' })).getByText('Done.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Diff' }).textContent).toContain('-old\n+new');

    // Each poll asked for what came after the last event, and there are no more of them.
    expect(polls().map((r) => r.query.after)).toEqual(['0', '0', '5']);
    await tick(POLL_MS * 10);
    expect(polls()).toHaveLength(3);
  });

  describe('with other agents', () => {
    const agents = [
      { agentProfileId: 'agent-2', agentProfileName: 'Builder', canEdit: true },
      { agentProfileId: 'agent-3', agentProfileName: 'Reviewer', canEdit: false },
    ];
    const started = (agentCall, agentProfileId, text) => ({ type: 'agent_started', agentCall, agentProfileId, text });
    const group = (name) => screen.getByRole('group', { name });

    it('shows which agent did what while the calls are mixed, and keeps a closed group closed', async () => {
      withClock();
      const run = makeRun({ status: 'running', agentProfileName: 'Lead', agents });
      serve({ runs: [run], events: { [run.id]: [
        { type: 'message', text: 'Planning.' },
        { type: 'tool_used', tool: 'read', path: 'plan.md', succeeded: true },
        started(1, 'agent-2', 'Fix <b>it</b>.'),
        started(2, 'agent-3', 'Check it.'),
        { type: 'tool_used', agentCall: 2, tool: 'read', path: 'a', succeeded: true },
        { type: 'tool_used', agentCall: 1, tool: 'edit', path: 'a', succeeded: true },
      ] } });
      open(run);
      await tick(0);
      const builder = group('1. Lead → Builder');
      expect(builder.textContent).toMatch(/Working.*Asked by Lead.*Fix <b>it<\/b>\..*Edited a/);
      expect(builder.textContent).not.toContain('Read a');
      expect(group('2. Lead → Reviewer').textContent).toMatch(/Working.*Check it\..*Read a/);
      // The steps of the main agent carry its name; a change of the status is nobody's step.
      const steps = screen.getByRole('region', { name: 'Events' }).querySelectorAll('section > ol > li');
      const outside = [...steps].filter((item) => !item.querySelector('details')).map((item) => item.lastChild.textContent);
      expect(outside).toEqual(['LeadPlanning.', 'Lead: Read plan.md']);
      expect(screen.getByText(/The agents are working and can change files/)).toBeTruthy();

      expect([builder.open, group('2. Lead → Reviewer').open]).toEqual([true, true]);
      const summary = builder.querySelector('summary');
      summary.focus();
      fireEvent.click(summary);
      expect(builder.open).toBe(false);

      api.addEvents(run, [
        { type: 'tool_used', agentCall: 1, tool: 'write', path: 'b', succeeded: true },
        { type: 'message', agentCall: 1, text: 'Fixed.\u202E' },
        { type: 'agent_finished', agentCall: 1, succeeded: true },
        { type: 'agent_finished', agentCall: 2, succeeded: false },
        started(3, 'agent-2', 'Once more.'),
      ]);
      await tick();
      expect(group('1. Lead → Builder')).toBe(builder);
      expect(builder.open).toBe(false);
      expect(document.activeElement).toBe(summary);
      expect(builder.textContent).toMatch(/Finished.*Report.*Fixed\.⟨U\+202E⟩/);
      expect(group('2. Lead → Reviewer').textContent).toContain('Stopped with an error');
      expect(group('3. Lead → Builder').textContent).toContain('Working');

      api.advance(run, { status: 'completed' });
      await tick();
      expect(group('3. Lead → Builder').textContent).toContain('Ended with the run');
      expect(screen.getByText('Completed', { selector: 'li > p' }).textContent).toBe('Completed');
      expect(screen.getByText(/The agents finished/)).toBeTruthy();
    });

    it('lists the agents, and passes them on to a new run', async () => {
      const run = makeRun({ status: 'completed', agents });
      serve({ runs: [run] });
      open(run);
      const link = await screen.findByRole('link', { name: 'New run like this' });
      expect(new URL(link.href).searchParams.get('agents')).toBe('agent-2:edit,agent-3:read');
      const details = screen.getByRole('complementary', { name: 'Details' });
      expect(within(details).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Builder Can edit', 'Reviewer Read only']);
      expect(within(details).getByRole('link', { name: 'Builder' }).getAttribute('href')).toBe('/agents/agent-2');
    });

    it('speaks of all agents when the run is cancelled', async () => {
      withClock();
      const run = makeRun({ status: 'running', agents: [agents[1]] });
      serve({ runs: [run] });
      open(run);
      await tick(0);
      expect(screen.getByText(/None of them can change files/)).toBeTruthy();
      await press(screen.getByRole('button', { name: 'Cancel run' }));
      const dialog = screen.getByRole('dialog', { name: 'Cancel this run?' });
      expect(dialog.textContent).toContain('All agents are stopped.');
      await press(within(dialog).getByRole('button', { name: 'Cancel run' }));
      expect(screen.getByText(/The agents are being stopped/)).toBeTruthy();
      api.advance(run, { status: 'cancelled' });
      await tick();
      expect(screen.getByText('The run was cancelled and the agents were stopped.')).toBeTruthy();
    });
  });

  it('reads waiting events at once, also of a finished run', async () => {
    withClock();
    const run = makeRun({ status: 'completed' });
    const messages = Array.from({ length: 5 }, (_, index) => ({ type: 'message', text: `Message ${index}` }));
    serve({ runs: [run], events: { [run.id]: messages }, pageSize: 2 });
    open(run);
    await tick(0);
    expect(within(screen.getByRole('region', { name: 'Events' })).getAllByRole('listitem')).toHaveLength(5);
    expect(polls()).toHaveLength(3);
    expect(screen.getByText('No files were changed.')).toBeTruthy();
  });

  it('sends one request at a time while the API is slow, and none after the page is left', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    const { unmount } = open(run);
    await tick(0);
    api.hold(/\/events$/);
    await tick(POLL_MS * 20);
    expect(polls()).toHaveLength(2);

    api.release();
    await tick(0);
    unmount();
    const { signal } = api.fetch.mock.lastCall[1];
    expect(signal.aborted).toBe(true);
    await tick(POLL_MS * 20);
    expect(polls()).toHaveLength(2);
  });

  it('keeps what is shown when a poll fails, says so, and recovers', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    open(run);
    await tick(0);
    api.failNext('GET', /\/events$/, { status: 500, code: 'INTERNAL_ERROR' });
    await tick();
    expect(screen.getByText(/may be out of date/)).toBeTruthy();
    expect(status()).toBe('Running');
    await tick(POLL_MS * 2);
    expect(screen.queryByText(/may be out of date/)).toBeNull();
  });

  it('cancels after a confirmation and shows "Cancelling" until the run is final', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    open(run);
    await tick(0);

    await press(screen.getByRole('button', { name: 'Cancel run' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel this run?' });
    expect(requestsTo('POST', /\/cancel$/)).toEqual([]);
    await press(within(dialog).getByRole('button', { name: 'Cancel run' }));
    expect(status()).toBe('Cancelling');
    expect(screen.queryByRole('button', { name: 'Cancel run' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Status' }));

    api.advance(run, { status: 'cancelled', changedFiles: [{ path: 'a', change: 'added', ignored: false }] });
    await tick();
    expect(status()).toBe('Cancelled');
    // What it changed before it was stopped is there to review.
    expect(within(screen.getByRole('list', { name: 'Changed files' })).getByText('a')).toBeTruthy();
  });

  it('keeps a failed cancel in the dialog, and accepts that the run has just finished', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    open(run);
    await tick(0);
    await press(screen.getByRole('button', { name: 'Cancel run' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel this run?' });
    const confirm = within(dialog).getByRole('button', { name: 'Cancel run' });

    api.failNext('POST', /\/cancel$/, { status: 500, code: 'INTERNAL_ERROR' });
    await press(confirm);
    expect(within(dialog).getByRole('heading', { name: 'The run was not cancelled' })).toBeTruthy();

    api.failNext('POST', /\/cancel$/, { status: 409, code: 'EXECUTION_FINISHED' });
    await press(confirm);
    expect(screen.queryByRole('dialog', { name: 'Cancel this run?' })).toBeNull();
    expect(screen.getByText('It had already finished.')).toBeTruthy();
  });

  it('does not move the keyboard focus when events arrive', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    open(run);
    await tick(0);
    const cancel = screen.getByRole('button', { name: 'Cancel run' });
    cancel.focus();
    api.addEvents(run, [{ type: 'message', text: 'News.' }]);
    await tick();
    expect(screen.getByText('News.')).toBeTruthy();
    expect(document.activeElement).toBe(cancel);

    // The button goes away with the end of the run: its focus stays near.
    api.advance(run, { status: 'completed' });
    await tick();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Status' }));
  });

  it('leaves the focus alone when the run ends and the Cancel button did not have it', async () => {
    withClock();
    const run = makeRun({ status: 'running' });
    serve({ runs: [run] });
    open(run);
    await tick(0);
    api.advance(run, { status: 'completed' });
    await tick();
    expect(status()).toBe('Completed');
    expect(document.activeElement).toBe(document.body);
  });

  it('explains a failure, with the time after which the plan limit is reset', async () => {
    const retryAt = '2026-12-24T08:30:00.000Z';
    const run = makeRun({ status: 'failed', failure: { code: 'plan_limit_reached', message: 'Limit.', retryAt } });
    serve({ runs: [run] });
    const { container } = open(run);
    expect(await screen.findByText('The limit of your Claude plan was reached.')).toBeTruthy();
    expect(container.querySelector(`time[datetime="${retryAt}"]`)).toBeTruthy();
  });

  it('marks the files that run later and puts them first', async () => {
    const run = makeRun({
      status: 'completed',
      changedFiles: [
        { path: 'README.md', change: 'modified', ignored: false },
        { path: '.github/workflows/ci.yml', change: 'added', ignored: false },
        { path: 'package.json', change: 'modified', ignored: false },
      ],
    });
    serve({ runs: [run] });
    open(run);
    const list = await screen.findByRole('list', { name: 'Changed files' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Added.github/workflows/ci.ymlRuns later: CI workflow',
      'Modifiedpackage.jsonRuns later: build or package file',
      'ModifiedREADME.md',
    ]);
    expect(screen.getByText(/Read the changes before you run anything/)).toBeTruthy();
    expect(screen.getByText(/Edits that you made in the folder during the run/)).toBeTruthy();
  });

  it('says when the diff was cut and when the list of files reached its limit', async () => {
    const changedFiles = Array.from({ length: 1000 }, (_, index) => ({ path: `f${index}`, change: 'added', ignored: false }));
    const run = makeRun({ status: 'failed', changedFiles });
    serve({ runs: [run], diffs: { [run.id]: { diff: 'diff --git a/f0 b/f0\n', truncated: true } } });
    const { container } = open(run);
    // Not findByText: it looks at each of the 1,000 rows, again and again.
    await waitFor(() => expect(container.textContent).toContain('The diff was too long and was cut'));
    expect(container.textContent).toContain('The list ends at 1,000 files');
  });

  it('shows text from the agent and from files as text, never as markup', async () => {
    const evil = '<img src=x onerror="globalThis.hacked = true"><script>globalThis.hacked = true</script>';
    const run = makeRun({
      status: 'failed',
      prompt: evil,
      result: evil,
      model: evil,
      failure: { code: 'agent_failed', message: evil, retryAt: null },
      changedFiles: [{ path: evil.replaceAll('/', ''), change: 'added', ignored: false }],
    });
    serve({
      runs: [run],
      events: { [run.id]: [{ type: 'message', text: evil }, { type: 'tool_used', tool: 'write', path: evil.replaceAll('/', ''), succeeded: true }] },
      diffs: { [run.id]: { diff: `diff --git a/a b/a\n@@ -0,0 +1 @@\n+${evil}\n+a\u202Eb\n`, truncated: false } },
    });
    const { container } = open(run);
    const diff = await screen.findByRole('region', { name: 'Diff' });
    expect(diff.textContent).toContain(`+${evil}\n+a⟨U+202E⟩b`);
    expect(await screen.findByText('Wrote', { exact: false, selector: 'p' })).toBeTruthy();
    expect(container.querySelectorAll('img, script')).toHaveLength(0);
    expect(globalThis.hacked).toBeUndefined();
  });

  describe('Commit changes', () => {
    const files = [
      { path: 'README.md', change: 'modified', ignored: false },
      { path: 'package.json', change: 'modified', ignored: false },
      { path: 'dist/out.js', change: 'added', ignored: true },
    ];
    const committable = (overrides) => makeRun({ status: 'completed', changedFiles: files, commit: makeCommit('available'), ...overrides });
    const section = () => screen.getByRole('region', { name: 'Commit' });
    const button = () => within(section()).getByRole('button', { name: 'Commit changes' });
    const openDialog = async () => {
      await press(button());
      return screen.getByRole('dialog', { name: 'Commit these changes?' });
    };
    const messageField = (dialog) => within(dialog).getByRole('textbox', { name: /Commit message/ });
    const requests = () => requestsTo('POST', /\/commit$/);

    it('asks for a message, sends it once, and follows the worker until the hash is there', async () => {
      withClock();
      const run = committable({ prompt: 'Fix the typos.\nAll of them.' });
      serve({ runs: [run], diffs: { [run.id]: { diff: 'diff --git a/a b/a\n', truncated: false } } });
      open(run);
      await tick(0);
      // Below the diff: it is read first.
      const position = screen.getByRole('region', { name: 'Diff' }).compareDocumentPosition(section());
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(screen.getByRole('list', { name: 'Changed files' })).getByText('Ignored by Git: not committed')).toBeTruthy();

      const dialog = await openDialog();
      expect(dialog.textContent).toContain('2 files in one commit');
      expect(dialog.textContent).toContain('1 file that Git ignores is not part of the commit');
      expect(within(dialog).getByRole('list', { name: 'Files that run later' }).textContent).toBe('package.json');
      expect(dialog.textContent).not.toContain('The status of this run');
      expect(messageField(dialog).value).toBe('Fix the typos.');

      fireEvent.change(messageField(dialog), { target: { value: ' ' } });
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(within(dialog).getByText('Write a commit message.')).toBeTruthy();
      expect(requests()).toEqual([]);

      fireEvent.change(messageField(dialog), { target: { value: 'Fix two typos' } });
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(requests().map((r) => r.body)).toEqual([{ message: 'Fix two typos' }]);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(within(section()).queryByRole('button')).toBeNull();
      expect(section().textContent).toMatch(/Waiting for the worker.*24 hours/);
      expect(document.activeElement).toBe(section());

      const runs = () => requestsTo('GET', `/executions/${run.id}`).length;
      const before = runs();
      await tick(POLL_MS * 2);
      expect(runs()).toBe(before + 2);
      const hash = '0123456789'.repeat(4);
      api.advance(run, { commit: { ...api.runs[0].commit, state: 'committed', hash, finishedAt: '2026-12-23T12:00:00.000Z' } });
      await tick();
      expect(section().textContent).toContain('Committed as 0123456.');
      const after = runs();
      await tick(POLL_MS * 10);
      expect(runs()).toBe(after);
    });

    it('goes on after a reload of the page, and through failed polls', async () => {
      withClock();
      const run = committable({ commit: makeCommit('requested', { message: 'Fix', requestedAt: '2026-12-23T12:00:00.000Z' }) });
      serve({ runs: [run] });
      open(run);
      await tick(0);
      expect(section().textContent).toContain('Waiting for the worker');
      api.failNext('GET', new RegExp(`/executions/${run.id}$`), { status: 500, code: 'INTERNAL_ERROR' });
      await tick();
      expect(screen.getByText(/may be out of date/)).toBeTruthy();
      await tick(POLL_MS * 2);
      expect(screen.queryByText(/may be out of date/)).toBeNull();
    });

    it('explains a refusal and offers another try with the same message', async () => {
      withClock();
      const failure = { code: 'changes_differ', message: 'Not the same.' };
      const times = { requestedAt: '2026-12-23T12:00:00.000Z', finishedAt: '2026-12-23T12:00:01.000Z' };
      const run = committable({ commit: makeCommit('failed', { message: 'My message', failure, ...times }) });
      serve({ runs: [run] });
      open(run);
      await tick(0);
      expect(section().textContent).toMatch(/Nothing was committed\. The files or the staged changes are not the ones shown here.*Not the same\./);
      const dialog = await openDialog();
      expect(messageField(dialog).value).toBe('My message');
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(section().textContent).toContain('Waiting for the worker');
    });

    it('takes the message from the task, and names the status of a run that did not complete', async () => {
      const project = makeProject({ name: 'App' });
      const task = makeTask({ title: 'Correct the README', projectId: project.id });
      const run = committable({ status: 'cancelled', taskId: task.id });
      serve({ runs: [run], projects: [project], tasks: [task] });
      open(run);
      await userEvent.click(await screen.findByRole('button', { name: 'Commit changes' }));
      const dialog = screen.getByRole('dialog', { name: 'Commit these changes?' });
      await waitFor(() => expect(messageField(dialog).value).toBe('Correct the README'));
      expect(dialog.textContent).toContain('The status of this run is Cancelled');
    });

    it('starts with the suggested message, and sends what the owner made of it', async () => {
      withClock();
      const suggestion = { state: 'ready', message: 'Correct two typos\n\nIn <b>README</b>.' };
      const run = committable({ commit: makeCommit('available', { suggestion }) });
      serve({ runs: [run] });
      open(run);
      await tick(0);
      const dialog = await openDialog();
      expect(messageField(dialog).value).toBe(suggestion.message);
      expect(within(dialog).getByRole('status').textContent).toMatch(/wrote this message from the changes. Check it/);
      fireEvent.change(messageField(dialog), { target: { value: 'Correct typos' } });
      expect(within(dialog).getByRole('status').textContent).toBe('');
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(requests().map((r) => r.body)).toEqual([{ message: 'Correct typos' }]);
    });

    it.each([
      ['takes the place of the default message', null, 'Correct two typos'],
      ['never replaces what the owner typed', 'My own', 'My own'],
      ['never fills a field the owner emptied', '', ''],
    ])('a suggestion that arrives while the dialog is open %s', async (_name, typed, expected) => {
      withClock();
      const run = committable({ commit: makeCommit('available', { suggestion: { state: 'writing', message: null } }) });
      serve({ runs: [run] });
      open(run);
      await tick(0);
      const dialog = await openDialog();
      expect(messageField(dialog).value).toBe('Fix the typos.');
      expect(within(dialog).getByRole('status').textContent).toMatch(/is writing a message.*not have to wait/);
      expect(within(dialog).getByRole('button', { name: 'Commit' }).disabled).toBe(false);
      if (typed !== null) fireEvent.change(messageField(dialog), { target: { value: typed } });

      api.advance(run, { commit: makeCommit('available', { suggestion: { state: 'ready', message: 'Correct two typos' } }) });
      await tick();
      expect(messageField(dialog).value).toBe(expected);
      const polls = requestsTo('GET', `/executions/${run.id}`).length;
      await tick(POLL_MS * 5);
      expect(requestsTo('GET', `/executions/${run.id}`)).toHaveLength(polls);
    });

    it('keeps a failed request in the dialog, and shows a commit that another tab asked for', async () => {
      withClock();
      const run = committable();
      serve({ runs: [run] });
      open(run);
      await tick(0);
      const dialog = await openDialog();
      api.failNext('POST', /\/commit$/, { status: 500, code: 'INTERNAL_ERROR' });
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(within(dialog).getByText('The commit was not requested')).toBeTruthy();

      api.advance(run, { commit: makeCommit('requested', { message: 'Other tab', requestedAt: '2026-12-23T12:00:00.000Z' }) });
      await press(within(dialog).getByRole('button', { name: 'Commit' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('No second commit was requested')).toBeTruthy();
      expect(section().textContent).toContain('Waiting for the worker');
    });

    it('has no button when DevPilot cannot commit, or when the diff did not load', async () => {
      const run = committable({ commit: makeCommit('unavailable') });
      serve({ runs: [run] });
      const { unmount } = open(run);
      expect((await screen.findByRole('region', { name: 'Commit' })).textContent).toMatch(/cannot commit these changes.*git diff/);
      expect(screen.queryByRole('button', { name: 'Commit changes' })).toBeNull();
      unmount();

      const other = committable();
      serve({ runs: [other] });
      api.failNext('GET', /\/diff$/, { status: 500, code: 'INTERNAL_ERROR' });
      open(other);
      expect(await screen.findByText('Could not load the diff')).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Commit' })).toBeNull();
    });
  });

  it('says that an unknown run was not found, and offers to repeat a failed load', async () => {
    serve();
    open({ id: 'unknown' });
    expect(await screen.findByRole('heading', { name: 'Run not found' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
