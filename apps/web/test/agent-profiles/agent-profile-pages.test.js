// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { makeAiModel, makeAiProvider } from '../ai-models/fake-ai-catalog-api.js';
import { makeAiTool } from '../ai-tools/fake-ai-tools-api.js';
import { makeDocument } from '../knowledge/fake-knowledge-api.js';
import { makeProject } from '../projects/fake-projects-api.js';

import { createFakeAgentProfilesApi, makeProfile } from './fake-agent-profiles-api.js';

const router = vi.hoisted(() => ({
  pathname: '/agents',
  query: {},
  asPath: '/agents',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: AgentsPage } = await import('../../src/pages/agents/index.js');
const { default: NewProfilePage } = await import('../../src/pages/agents/new.js');
const { default: ProfilePage } = await import('../../src/pages/agents/[profileId].js');

let api;

function useApi(data) {
  api = createFakeAgentProfilesApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(Page, { pathname = '/agents', query = {} } = {}) {
  router.pathname = pathname;
  router.query = query;
  const tree = () => (
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </RouterContext.Provider>
  );
  const view = render(tree());
  return {
    ...view,
    navigate(nextQuery) {
      router.query = nextQuery;
      view.rerender(tree());
    },
  };
}

const requestsTo = (method, path) =>
  api.requests.filter((r) => r.method === method && (path instanceof RegExp ? path.test(r.path) : r.path === path));
const names = (table) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('link')[0].textContent);
/** 101 records, one more than a page holds: "Tool 001" … "Tool 101". */
const many = (make, field, label) =>
  Array.from({ length: 101 }, (_, index) => make({ [field]: `${label} ${String(index + 1).padStart(3, '0')}` }));
const SHALLOW = { shallow: true, scroll: false };
const NOTICE = /saved configuration, not a running agent/;
// A profile is not a running agent: nothing here starts or stops one. The only
// way to a run is the link to its form, on the page of an enabled profile.
const RUN_WORDS = /\b(run|start|launch|execute|stop)\b/i;

function expectNoRunControls({ except = null } = {}) {
  for (const control of [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]) {
    if (control !== except) expect(control.textContent).not.toMatch(RUN_WORDS);
  }
}

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Agents list', () => {
  it('lists profiles with their role and state, says they are configurations, and offers no run controls', async () => {
    useApi({
      profiles: [
        makeProfile({ name: 'Code Reviewer', role: 'reviewer', capabilities: ['code_review', 'testing'] }),
        makeProfile({ name: 'Planner', role: 'planner', isEnabled: false, description: 'Breaks work down.' }),
      ],
    });
    renderPage(AgentsPage);

    const table = await screen.findByRole('table', { name: 'Agent profiles' });
    expect(names(table)).toEqual(['Planner', 'Code Reviewer']);
    expect(screen.getByText(NOTICE)).toBeTruthy();

    const reviewer = within(table).getByRole('link', { name: 'Code Reviewer' }).closest('tr');
    expect(within(reviewer).getByText('reviewer')).toBeTruthy();
    expect(within(reviewer).getByText('Enabled')).toBeTruthy();
    expect(within(reviewer).getByText('code_review')).toBeTruthy();
    expect(within(table).getByRole('link', { name: 'Code Reviewer' }).getAttribute('href')).toBe(
      `/agents/${api.profiles[0].id}`,
    );
    const planner = within(table).getByRole('link', { name: 'Planner' }).closest('tr');
    expect(within(planner).getByText('Disabled')).toBeTruthy();
    expect(within(planner).getByText('Breaks work down.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New profile' }).getAttribute('href')).toBe('/agents/new');
    expectNoRunControls();
  });

  it('loads the list the URL describes and keeps filter changes in the URL', async () => {
    useApi({
      profiles: [
        makeProfile({ name: 'Reviewer', role: 'reviewer' }),
        makeProfile({ name: 'Off reviewer', role: 'reviewer', isEnabled: false }),
        makeProfile({ name: 'Planner', role: 'planner' }),
      ],
    });
    const user = userEvent.setup();
    renderPage(AgentsPage, { query: { role: 'reviewer', isEnabled: 'true', sortBy: 'name', sortOrder: 'asc' } });

    const table = await screen.findByRole('table', { name: 'Agent profiles' });
    expect(names(table)).toEqual(['Reviewer']);
    expect(requestsTo('GET', '/agent-profiles')[0].query).toMatchObject({ role: 'reviewer', isEnabled: 'true' });
    expect(screen.getByRole('searchbox', { name: 'Role' }).value).toBe('reviewer');
    expect(screen.getByRole('combobox', { name: 'State' }).value).toBe('true');

    await user.selectOptions(screen.getByRole('combobox', { name: 'State' }), '');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/agents', query: { role: 'reviewer', sortBy: 'name', sortOrder: 'asc' } },
      undefined,
      SHALLOW,
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/agents', query: { sortBy: 'name', sortOrder: 'asc' } },
      undefined,
      SHALLOW,
    );
  });

  it('disables and enables a profile in place', async () => {
    useApi({ profiles: [makeProfile({ name: 'Reviewer' })] });
    const user = userEvent.setup();
    renderPage(AgentsPage);

    await user.click(await screen.findByRole('button', { name: 'Disable “Reviewer”' }));
    const row = (await screen.findByRole('button', { name: 'Enable “Reviewer”' })).closest('tr');
    expect(within(row).getByText('Disabled')).toBeTruthy();
    expect(requestsTo('PATCH', /^\/agent-profiles\//)[0].body).toEqual({ isEnabled: false });
    expect(api.profiles[0].isEnabled).toBe(false);
  });

  it('keeps the state and says why when Disable fails', async () => {
    useApi({ profiles: [makeProfile({ name: 'Reviewer' })] });
    api.failNext('PATCH', /^\/agent-profiles\//, { status: 500, code: 'INTERNAL_ERROR' });
    const user = userEvent.setup();
    renderPage(AgentsPage);

    await user.click(await screen.findByRole('button', { name: 'Disable “Reviewer”' }));
    expect(await screen.findByText('“Reviewer” was not disabled')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable “Reviewer”' })).toBeTruthy();
  });

  it('duplicates a profile and shows the copy', async () => {
    useApi({ profiles: [makeProfile({ name: 'Reviewer', capabilities: ['code_review'] })] });
    const user = userEvent.setup();
    renderPage(AgentsPage, { query: { sortBy: 'name', sortOrder: 'asc' } });

    await user.click(await screen.findByRole('button', { name: 'Duplicate “Reviewer”' }));
    expect(await screen.findByRole('link', { name: 'Reviewer — Copy' })).toBeTruthy();
    expect(screen.getByText('Profile duplicated')).toBeTruthy();
    expect(requestsTo('POST', /\/duplicate$/)[0].body).toEqual({});
    expect(api.profiles[1]).toMatchObject({ name: 'Reviewer — Copy', capabilities: ['code_review'] });
  });

  it('invites to create the first profile', async () => {
    useApi();
    renderPage(AgentsPage);
    expect(await screen.findByRole('heading', { name: 'No agent profiles yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create a profile' }).getAttribute('href')).toBe('/agents/new');
  });
});

/** The reference data of the form tests. */
function referenceData() {
  const tool = makeAiTool({ name: 'Claude Code' });
  const offTool = makeAiTool({ name: 'Old IDE', isEnabled: false });
  const provider = makeAiProvider({ name: 'Anthropic' });
  const model = makeAiModel({ name: 'Opus', providerId: provider.id });
  const alpha = makeProject({ name: 'Alpha' });
  const old = makeProject({ name: 'Old project', status: 'archived' });
  const rules = makeDocument({ title: 'Coding rules' });
  const spec = makeDocument({ title: 'Alpha spec', projectId: alpha.id });
  return { tool, offTool, provider, model, alpha, old, rules, spec };
}

function dataFor(refs, profiles = []) {
  return {
    profiles,
    tools: [refs.tool, refs.offTool],
    providers: [refs.provider],
    models: [refs.model],
    projects: [refs.alpha, refs.old],
    documents: [refs.rules, refs.spec],
  };
}

describe('New agent profile', () => {
  it('creates a profile from a blank form and opens it', async () => {
    const refs = referenceData();
    useApi(dataFor(refs));
    const user = userEvent.setup();
    renderPage(NewProfilePage, { pathname: '/agents/new' });

    await user.type(await screen.findByRole('textbox', { name: /^Name/ }), 'Reviewer');
    await user.type(screen.getByRole('textbox', { name: /^Role/ }), 'reviewer');
    await user.type(screen.getByRole('textbox', { name: /^Instructions/ }), 'Review the change.');
    expect(screen.getByText(/18 \/ 20,000 characters/)).toBeTruthy();
    expect(within(screen.getByRole('combobox', { name: 'Preferred tool' })).getByRole('option', { name: 'Old IDE (disabled)' })).toBeTruthy();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Preferred tool' }), 'Claude Code');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Preferred model' }), 'Opus · Anthropic');
    await user.type(screen.getByRole('textbox', { name: /^Capabilities/ }), 'code_review, testing');

    const projects = screen.getByRole('group', { name: 'Projects' });
    // An archived project cannot be added (G-08): it is not offered.
    expect(within(projects).queryByRole('checkbox', { name: 'Old project' })).toBeNull();
    await user.click(within(projects).getByRole('checkbox', { name: 'Alpha' }));
    await user.click(within(screen.getByRole('group', { name: 'Knowledge documents' })).getByRole('checkbox', { name: /Alpha spec/ }));
    await user.click(screen.getByRole('button', { name: 'Create profile' }));

    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(requestsTo('POST', '/agent-profiles')[0].body).toEqual({
      name: 'Reviewer',
      role: 'reviewer',
      description: null,
      instructions: 'Review the change.',
      preferredToolId: refs.tool.id,
      preferredModelId: refs.model.id,
      capabilities: ['code_review', 'testing'],
      projectIds: [refs.alpha.id],
      knowledgeDocumentIds: [refs.spec.id],
      isEnabled: true,
    });
    expect(router.push).toHaveBeenCalledWith({ pathname: '/agents/[profileId]', query: { profileId: api.profiles[0].id } });
    expectNoRunControls();
  });

  it('checks the values before sending them', async () => {
    useApi(dataFor(referenceData()));
    const user = userEvent.setup();
    renderPage(NewProfilePage, { pathname: '/agents/new' });

    await user.click(await screen.findByRole('button', { name: 'Create profile' }));
    expect(await screen.findByText('Enter a profile name.')).toBeTruthy();
    expect(screen.getByText('Write the instructions of this profile.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /^Name/ }));
    expect(requestsTo('POST', '/agent-profiles')).toHaveLength(0);
  });

  it('starts from a template: the form is filled, the name left empty, archived references dropped', async () => {
    const refs = referenceData();
    const template = makeProfile({
      name: 'Code Reviewer',
      role: 'reviewer',
      instructions: 'Review the proposed changes.',
      preferredToolId: refs.tool.id,
      projectIds: [refs.alpha.id, refs.old.id],
      isEnabled: false,
    });
    useApi(dataFor(refs, [template, makeProfile({ name: 'Architect' })]));
    const user = userEvent.setup();
    renderPage(NewProfilePage, { pathname: '/agents/new', query: { from: template.id } });

    const name = await screen.findByRole('textbox', { name: /^Name/ });
    expect(name.value).toBe('');
    expect(screen.getByRole('textbox', { name: /^Instructions/ }).value).toBe('Review the proposed changes.');
    expect(screen.getByRole('combobox', { name: 'Preferred tool' }).value).toBe(refs.tool.id);
    expect(screen.getByRole('checkbox', { name: 'Enabled' }).checked).toBe(true);
    const projects = screen.getByRole('group', { name: 'Projects' });
    expect(within(projects).getByRole('checkbox', { name: 'Alpha' }).checked).toBe(true);
    expect(within(projects).queryByRole('checkbox', { name: /archived/i })).toBeNull();
    expect((await screen.findByRole('option', { name: 'Architect' })).selected).toBe(false);
    expect(screen.getByRole('combobox', { name: /^Start from/ }).value).toBe(template.id);

    await user.type(name, 'My reviewer');
    await user.click(screen.getByRole('button', { name: 'Create profile' }));
    await waitFor(() => expect(requestsTo('POST', '/agent-profiles')).toHaveLength(1));
    expect(requestsTo('POST', '/agent-profiles')[0].body).toMatchObject({
      name: 'My reviewer',
      role: 'reviewer',
      projectIds: [refs.alpha.id],
      isEnabled: true,
    });
    // The template itself is untouched.
    expect(api.profiles[0].name).toBe('Code Reviewer');
  });

  it('offers every template, tool, model, project and document when there are more than 100 (#147)', async () => {
    const provider = makeAiProvider({ name: 'Provider' });
    const data = {
      profiles: many(makeProfile, 'name', 'Template'),
      tools: many(makeAiTool, 'name', 'Tool'),
      providers: [provider],
      models: many((values) => makeAiModel({ providerId: provider.id, ...values }), 'name', 'Model'),
      projects: many(makeProject, 'name', 'Project'),
      documents: many(makeDocument, 'title', 'Document'),
    };
    useApi(data);
    renderPage(NewProfilePage, { pathname: '/agents/new' });

    const optionsOf = (select) => [...select.options].slice(1).map((option) => option.textContent);
    const tool = await screen.findByLabelText('Preferred tool');
    expect(optionsOf(tool)).toEqual(data.tools.map((item) => item.name));
    expect(optionsOf(screen.getByLabelText('Preferred model'))).toEqual(
      data.models.map((item) => `${item.name} · Provider`),
    );
    await waitFor(() => {
      expect(optionsOf(screen.getByLabelText('Start from'))).toEqual(data.profiles.map((item) => item.name));
    });
    // One pass over the form: a query for each of the 202 checkboxes is slow.
    const labels = [...document.querySelectorAll('fieldset label > span:first-child')].map((label) => label.textContent);
    expect(labels).toEqual([...data.projects.map((item) => item.name), ...data.documents.map((item) => item.title)]);
  });

  it('switches the starting point through the URL', async () => {
    const template = makeProfile({ name: 'Planner' });
    useApi(dataFor(referenceData(), [template]));
    const user = userEvent.setup();
    renderPage(NewProfilePage, { pathname: '/agents/new' });

    const select = await screen.findByRole('combobox', { name: /^Start from/ });
    await screen.findByRole('option', { name: 'Planner' });
    await user.selectOptions(select, 'Planner');
    expect(router.replace).toHaveBeenCalledWith(
      { pathname: '/agents/new', query: { from: template.id } },
      undefined,
      SHALLOW,
    );
  });

  it('marks the references the API refuses', async () => {
    const refs = referenceData();
    useApi(dataFor(refs));
    const user = userEvent.setup();
    renderPage(NewProfilePage, { pathname: '/agents/new' });

    await user.type(await screen.findByRole('textbox', { name: /^Name/ }), 'Reviewer');
    await user.type(screen.getByRole('textbox', { name: /^Role/ }), 'reviewer');
    await user.type(screen.getByRole('textbox', { name: /^Instructions/ }), 'Review.');
    await user.click(screen.getByRole('checkbox', { name: 'Alpha' }));
    // Archived in another tab after the form loaded.
    api.projects.find((project) => project.id === refs.alpha.id).status = 'archived';
    await user.click(screen.getByRole('button', { name: 'Create profile' }));

    expect(
      await screen.findByText('A selected project is archived. Clear it, or restore the project first.'),
    ).toBeTruthy();
    const projects = screen.getByRole('group', { name: 'Projects' });
    expect(within(projects).getByText('Not available')).toBeTruthy();
    expect(document.activeElement).toBe(within(projects).getByRole('checkbox', { name: /Alpha/ }));
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('Agent profile page', () => {
  function profileWithReferences(refs) {
    return makeProfile({
      name: 'Code Reviewer',
      description: 'Reviews changes.',
      role: 'reviewer',
      instructions: 'Line one.\nLine two.',
      preferredToolId: refs.tool.id,
      preferredModelId: refs.model.id,
      capabilities: ['code_review'],
      projectIds: [refs.alpha.id, refs.old.id],
      knowledgeDocumentIds: [refs.rules.id, '00000000-0000-4000-9000-999999999999'],
    });
  }

  function renderProfile(profile) {
    return renderPage(ProfilePage, { pathname: '/agents/[profileId]', query: { profileId: profile.id } });
  }

  it('shows the configuration with named references, and only a link to the run form', async () => {
    const refs = referenceData();
    const profile = profileWithReferences(refs);
    useApi(dataFor(refs, [profile]));
    renderProfile(profile);

    expect(await screen.findByRole('heading', { level: 1, name: 'Code Reviewer' })).toBeTruthy();
    expect(screen.getByText('Reviews changes.')).toBeTruthy();
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByText(/Line one\.\s+Line two\./)).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Claude Code' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Opus · Anthropic' })).toBeTruthy();

    const projects = screen.getByRole('region', { name: 'Projects' });
    expect(within(projects).getByRole('link', { name: 'Alpha' }).getAttribute('href')).toBe(`/projects/${refs.alpha.id}`);
    expect(within(projects).getByRole('link', { name: 'Old project (archived)' })).toBeTruthy();
    const documents = screen.getByRole('region', { name: 'Knowledge documents' });
    expect(within(documents).getByRole('link', { name: 'Coding rules' }).getAttribute('href')).toBe(
      `/knowledge/${refs.rules.id}`,
    );
    expect(within(documents).getByText('Archived or unavailable document')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use as template' }).getAttribute('href')).toBe(
      `/agents/new?from=${profile.id}`,
    );
    const newRun = screen.getByRole('link', { name: 'New run' });
    expect(newRun.getAttribute('href')).toBe(`/runs/new?agentProfileId=${profile.id}`);
    expectNoRunControls({ except: newRun });
  });

  it('names stored references past the first 100 (#147)', async () => {
    const provider = makeAiProvider({ name: 'Provider' });
    const tools = many(makeAiTool, 'name', 'Tool');
    const models = many((values) => makeAiModel({ providerId: provider.id, ...values }), 'name', 'Model');
    const projects = many(makeProject, 'name', 'Project');
    const documents = many(makeDocument, 'title', 'Document');
    const profile = makeProfile({
      preferredToolId: tools.at(-1).id,
      preferredModelId: models.at(-1).id,
      projectIds: [projects.at(-1).id],
      knowledgeDocumentIds: [documents.at(-1).id],
    });
    useApi({ profiles: [profile], tools, providers: [provider], models, projects, documents });
    renderPage(ProfilePage, { pathname: '/agents/[profileId]', query: { profileId: profile.id } });

    for (const name of [/Tool 101/, /Model 101/, /Project 101/, /Document 101/]) {
      expect(await screen.findByText(name)).toBeTruthy();
    }
  });

  it('edits the profile, sending only the changed fields and keeping stored archived references', async () => {
    const refs = referenceData();
    const profile = profileWithReferences(refs);
    useApi(dataFor(refs, [profile]));
    const user = userEvent.setup();
    renderProfile(profile);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const save = await screen.findByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);
    // The stored archived project stays ticked: G-08 lets it be kept.
    const projects = screen.getByRole('group', { name: 'Projects' });
    expect(within(projects).getByRole('checkbox', { name: 'Old project (archived)' }).checked).toBe(true);

    await user.clear(screen.getByRole('textbox', { name: /^Role/ }));
    await user.type(screen.getByRole('textbox', { name: /^Role/ }), 'code-reviewer');
    await user.click(within(projects).getByRole('checkbox', { name: 'Alpha' }));
    await user.click(save);

    expect(await screen.findByRole('heading', { level: 1, name: 'Code Reviewer' })).toBeTruthy();
    expect(requestsTo('PATCH', /^\/agent-profiles\//)[0].body).toEqual({
      role: 'code-reviewer',
      projectIds: [refs.old.id],
    });
    expect(screen.getByText('code-reviewer')).toBeTruthy();
  });

  it('disables the profile and duplicates it', async () => {
    const refs = referenceData();
    const profile = profileWithReferences(refs);
    useApi(dataFor(refs, [profile]));
    const user = userEvent.setup();
    renderProfile(profile);

    await user.click(await screen.findByRole('button', { name: 'Disable' }));
    expect(await screen.findByRole('button', { name: 'Enable' })).toBeTruthy();
    expect(screen.getByText('Disabled')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    const copy = api.profiles[1];
    expect(copy.name).toBe('Code Reviewer — Copy');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/agents/[profileId]', query: { profileId: copy.id } });
  });

  it('says when the profile does not exist', async () => {
    useApi();
    renderPage(ProfilePage, { pathname: '/agents/[profileId]', query: { profileId: 'missing' } });
    expect(await screen.findByRole('heading', { name: 'Profile not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Agents' }).getAttribute('href')).toBe('/agents');
  });
});
