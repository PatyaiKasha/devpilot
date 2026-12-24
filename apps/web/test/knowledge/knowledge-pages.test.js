// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { makeProject } from '../projects/fake-projects-api.js';

import { createFakeKnowledgeApi, makeDocument } from './fake-knowledge-api.js';

const router = vi.hoisted(() => ({
  pathname: '/knowledge',
  query: {},
  asPath: '/knowledge',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: KnowledgeHubPage } = await import('../../src/pages/knowledge/index.js');
const { default: ProjectKnowledgePage } = await import('../../src/pages/projects/[projectId]/knowledge.js');
const { default: NewDocumentPage } = await import('../../src/pages/knowledge/new.js');
const { default: DocumentPage } = await import('../../src/pages/knowledge/[documentId].js');

let api;

function useApi(data) {
  api = createFakeKnowledgeApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(Page, { pathname = '/knowledge', query = {} } = {}) {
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
const titles = (table) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('link')[0].textContent);
const SHALLOW = { shallow: true, scroll: false };
const DOCUMENT_PATHNAME = '/knowledge/[documentId]';

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Knowledge Hub', () => {
  it('waits for the router before loading', async () => {
    useApi();
    router.isReady = false;
    renderPage(KnowledgeHubPage);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requestsTo('GET', '/knowledge')).toHaveLength(0);
  });

  it('lists global and project documents with their scope, category and a link to each', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const global = makeDocument({ title: 'Coding rules', category: 'coding_rules', tags: ['frontend'] });
    const own = makeDocument({ title: 'Alpha spec', projectId: alpha.id, category: 'technical_specification' });
    useApi({ projects: [alpha], documents: [global, own] });
    renderPage(KnowledgeHubPage);

    const table = await screen.findByRole('table', { name: 'Knowledge documents' });
    expect(titles(table)).toEqual(['Alpha spec', 'Coding rules']);
    expect(requestsTo('GET', '/knowledge')[0].query).not.toHaveProperty('projectId');

    const ownRow = within(table).getByRole('link', { name: 'Alpha spec' }).closest('tr');
    expect(within(ownRow).getByText('Technical specification')).toBeTruthy();
    expect(await within(ownRow).findByRole('link', { name: 'Alpha' })).toBeTruthy();
    expect(within(ownRow).getByRole('link', { name: 'Alpha' }).getAttribute('href')).toBe(
      `/projects/${alpha.id}/knowledge`,
    );
    const globalRow = within(table).getByRole('link', { name: 'Coding rules' }).closest('tr');
    expect(within(globalRow).getByText('Global')).toBeTruthy();
    expect(within(globalRow).getByText('frontend')).toBeTruthy();
    expect(within(table).getByRole('link', { name: 'Coding rules' }).getAttribute('href')).toBe(
      `/knowledge/${global.id}`,
    );
    expect(screen.getByRole('link', { name: 'New document' }).getAttribute('href')).toBe('/knowledge/new');
  });

  it('loads the list the URL describes and shows it in the controls', async () => {
    useApi({
      documents: [
        makeDocument({ title: 'ADR one', category: 'adr' }),
        makeDocument({ title: 'Note', category: 'notes' }),
        makeDocument({ title: 'ADR two', category: 'adr', projectId: 'prj_other' }),
      ],
    });
    renderPage(KnowledgeHubPage, { query: { projectId: 'null', category: 'adr', sortBy: 'title', sortOrder: 'asc' } });

    expect(titles(await screen.findByRole('table'))).toEqual(['ADR one']);
    expect(requestsTo('GET', '/knowledge')[0].query).toMatchObject({
      projectId: 'null',
      category: 'adr',
      sortBy: 'title',
      sortOrder: 'asc',
    });
    expect(screen.getByLabelText('Scope').value).toBe('null');
    expect(screen.getByLabelText('Category').value).toBe('adr');
    expect(screen.getByLabelText('Sort by').value).toBe('title:asc');
  });

  it('puts filters and search in the URL and clears them', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha], documents: [makeDocument({ title: 'One' })] });
    const view = renderPage(KnowledgeHubPage);
    await screen.findByRole('table');

    await userEvent.selectOptions(screen.getByLabelText('Category'), 'adr');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/knowledge', query: { category: 'adr' } }, undefined, SHALLOW);

    await screen.findByRole('option', { name: 'Alpha' });
    view.navigate({ category: 'adr' });
    await userEvent.selectOptions(screen.getByLabelText('Scope'), 'Alpha');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/knowledge', query: { projectId: alpha.id, category: 'adr' } },
      undefined,
      SHALLOW,
    );

    await userEvent.type(screen.getByLabelText('Search documents'), 'rules{Enter}');
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/knowledge', query: { q: 'rules', category: 'adr' } },
      undefined,
      SHALLOW,
    );

    await screen.findByRole('heading', { name: 'No documents match these filters' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/knowledge', query: {} }, undefined, SHALLOW);
  });

  it('shows the first-use empty state and the load error with Try again', async () => {
    useApi();
    api.failNext('GET', /^\/knowledge$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(KnowledgeHubPage);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INTERNAL_ERROR);
    expect(alert.textContent).toContain('req_fake');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'No documents yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Write a document' }).getAttribute('href')).toBe('/knowledge/new');
  });

  it('archives a document after confirmation', async () => {
    useApi({ documents: [makeDocument({ title: 'One' }), makeDocument({ title: 'Two' })] });
    renderPage(KnowledgeHubPage);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    let dialog = screen.getByRole('dialog', { name: 'Archive “One”?' });
    expect(dialog.textContent).toContain('cannot be restored');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(requestsTo('POST', /archive$/)).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    dialog = screen.getByRole('dialog', { name: 'Archive “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('Document archived')).toBeTruthy();
    await waitFor(() => expect(titles(screen.getByRole('table'))).toEqual(['Two']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps an archive failure in the dialog, and refreshes the list when it was already archived', async () => {
    useApi({ documents: [makeDocument({ title: 'One' })] });
    renderPage(KnowledgeHubPage);
    await screen.findByRole('table');

    api.failNext('POST', /archive$/, { status: 500, code: 'INTERNAL_ERROR' });
    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('req_fake');

    api.documents[0].archivedAt = '2026-12-02T10:00:00.000Z';
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText(ERROR_CODE_MESSAGES.ALREADY_ARCHIVED)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'No documents yet' })).toBeTruthy();
  });
});

describe('Project Knowledge tab', () => {
  const PATHNAME = '/projects/[projectId]/knowledge';

  it('lists the project documents only, with New document starting in the project', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({
      projects: [alpha],
      documents: [makeDocument({ title: 'Mine', projectId: alpha.id }), makeDocument({ title: 'Global' })],
    });
    renderPage(ProjectKnowledgePage, { pathname: PATHNAME, query: { projectId: alpha.id } });

    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Knowledge' }).getAttribute('aria-current')).toBe('page');
    const table = await screen.findByRole('table');
    expect(titles(table)).toEqual(['Mine']);
    expect(within(table).queryByRole('columnheader', { name: 'Scope' })).toBeNull();
    expect(screen.queryByLabelText('Scope')).toBeNull();
    expect(requestsTo('GET', '/knowledge')[0].query).toMatchObject({ projectId: alpha.id });
    expect(screen.getByRole('link', { name: 'New document' }).getAttribute('href')).toBe(
      `/knowledge/new?projectId=${alpha.id}`,
    );

    await userEvent.selectOptions(screen.getByLabelText('Category'), 'notes');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: PATHNAME, query: { category: 'notes', projectId: alpha.id } },
      undefined,
      SHALLOW,
    );
  });

  it('offers no new document in an archived project', async () => {
    const old = makeProject({ name: 'Old', status: 'archived' });
    useApi({ projects: [old] });
    renderPage(ProjectKnowledgePage, { pathname: PATHNAME, query: { projectId: old.id } });

    expect(await screen.findByRole('heading', { name: 'No documents in this project' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Archived project' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'New document' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Write a document' })).toBeNull();
  });
});

describe('New document page', () => {
  it('creates a global document from Markdown and opens it', async () => {
    useApi({ projects: [makeProject({ name: 'Alpha' }), makeProject({ name: 'Old', status: 'archived' })] });
    renderPage(NewDocumentPage, { pathname: '/knowledge/new' });

    const scope = await screen.findByLabelText('Scope');
    expect(scope.value).toBe('');
    // Only active projects can take a new document.
    expect(within(scope).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Global (all projects)',
      'Alpha',
    ]);

    await userEvent.click(screen.getByRole('button', { name: 'Create document' }));
    expect(screen.getByText('Enter a document title.')).toBeTruthy();
    expect(screen.getByText('Write the document content.')).toBeTruthy();
    expect(requestsTo('POST', '/knowledge')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText(/Title/), 'Frontend rules');
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'coding_rules');
    await userEvent.type(screen.getByLabelText('Tags'), 'frontend, standards');
    await userEvent.type(screen.getByLabelText(/Content/), '## JavaScript{Enter}Use **ESM**.');

    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const preview = screen.getByRole('region', { name: 'Rendered preview' });
    expect(within(preview).getByRole('heading', { level: 3, name: 'JavaScript' })).toBeTruthy();
    expect(within(preview).getByText('ESM').tagName).toBe('STRONG');
    await userEvent.click(screen.getByRole('button', { name: 'Write' }));

    await userEvent.click(screen.getByRole('button', { name: 'Create document' }));
    expect(await screen.findByText('Document created')).toBeTruthy();
    const [request] = requestsTo('POST', '/knowledge');
    expect(request.body).toEqual({
      projectId: null,
      title: 'Frontend rules',
      category: 'coding_rules',
      content: '## JavaScript\nUse **ESM**.',
      tags: ['frontend', 'standards'],
    });
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: DOCUMENT_PATHNAME,
      query: { documentId: api.documents[0].id },
    });
  });

  it('suggests the tags of other documents', async () => {
    useApi({ documents: [makeDocument({ tags: ['style'] }), makeDocument({ tags: ['standards'] }), makeDocument({ tags: ['standards'] })] });
    renderPage(NewDocumentPage, { pathname: '/knowledge/new' });
    const tags = await screen.findByLabelText('Tags');
    expect(requestsTo('GET', '/knowledge')).toHaveLength(0);
    await userEvent.type(tags, 'st');
    const listbox = await screen.findByRole('listbox', { name: 'Tags suggestions' });
    expect(within(listbox).getAllByRole('option').map((option) => option.textContent)).toEqual(['standards', 'style']);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove standards' })).toBeTruthy();
  });

  it('takes any tag when the documents cannot be loaded', async () => {
    useApi({ documents: [makeDocument({ tags: ['standards'] })] });
    api.failNext('GET', /^\/knowledge$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(NewDocumentPage, { pathname: '/knowledge/new' });
    await userEvent.type(await screen.findByLabelText('Tags'), 'st{Enter}');
    expect(requestsTo('GET', '/knowledge')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Remove st' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('preselects the project from the URL and marks a project error on the Scope field', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha] });
    renderPage(NewDocumentPage, { pathname: '/knowledge/new', query: { projectId: alpha.id } });

    await waitFor(() => expect(screen.getByLabelText('Scope').value).toBe(alpha.id));
    await userEvent.type(screen.getByLabelText(/Title/), 'Spec');
    await userEvent.type(screen.getByLabelText(/Content/), 'Text');
    api.failNext('POST', /^\/knowledge$/, { status: 422, code: 'PROJECT_ARCHIVED' });
    await userEvent.click(screen.getByRole('button', { name: 'Create document' }));

    expect(await screen.findByText(ERROR_CODE_MESSAGES.PROJECT_ARCHIVED)).toBeTruthy();
    expect(screen.getByLabelText('Scope').getAttribute('aria-invalid')).toBe('true');
    expect(router.push).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/projects/[projectId]/knowledge',
      query: { projectId: alpha.id },
    });
  });
});

describe('Document page', () => {
  function renderDocument(document) {
    return renderPage(DocumentPage, { pathname: DOCUMENT_PATHNAME, query: { documentId: document.id } });
  }

  it('renders the Markdown sanitized, with its details', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const document = makeDocument({
      title: 'Spec',
      projectId: alpha.id,
      category: 'architecture',
      tags: ['api'],
      content: '# Overview\n\nSee [docs](https://example.com).\n\n<script>window.pwned = true</script>\n\n[bad](javascript:alert(1))',
    });
    useApi({ projects: [alpha], documents: [document] });
    renderDocument(document);

    expect(await screen.findByRole('heading', { level: 1, name: 'Spec' })).toBeTruthy();
    const content = screen.getByRole('article', { name: 'Document content' });
    expect(within(content).getByRole('heading', { level: 2, name: 'Overview' })).toBeTruthy();
    expect(within(content).getByRole('link', { name: 'docs' }).getAttribute('href')).toBe('https://example.com');
    expect(content.querySelector('script')).toBeNull();
    expect(content.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(window.pwned).toBeUndefined();

    const details = screen.getByRole('complementary', { name: 'Details' });
    expect(within(details).getByText('Architecture')).toBeTruthy();
    expect(within(details).getByText('api')).toBeTruthy();
    expect((await within(details).findByRole('link', { name: 'Alpha' })).getAttribute('href')).toBe(
      `/projects/${alpha.id}/knowledge`,
    );
  });

  it('edits the document and sends only the changed fields', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const document = makeDocument({ title: 'Rules', content: 'Old text', tags: ['a'] });
    useApi({ projects: [alpha], documents: [document] });
    renderDocument(document);

    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Edit document' })).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);

    const content = screen.getByLabelText(/Content/);
    await userEvent.clear(content);
    await userEvent.type(content, 'New **text**');
    await userEvent.selectOptions(screen.getByLabelText('Scope'), 'Alpha');
    await userEvent.click(save);

    expect(await screen.findByText('Document saved')).toBeTruthy();
    expect(requestsTo('PATCH', /^\/knowledge\//)[0].body).toEqual({ projectId: alpha.id, content: 'New **text**' });
    const article = await screen.findByRole('article', { name: 'Document content' });
    expect(within(article).getByText('text').tagName).toBe('STRONG');
    expect(screen.getByRole('heading', { level: 1, name: 'Rules' })).toBeTruthy();
  });

  it('archives the document after confirmation and returns to its list', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const document = makeDocument({ title: 'Spec', projectId: alpha.id });
    useApi({ projects: [alpha], documents: [document] });
    renderDocument(document);

    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    const dialog = screen.getByRole('dialog', { name: 'Archive “Spec”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('Document archived')).toBeTruthy();
    expect(api.documents[0].archivedAt).not.toBeNull();
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/projects/[projectId]/knowledge',
      query: { projectId: alpha.id },
    });
  });

  it('shows an archived document read-only', async () => {
    const document = makeDocument({ title: 'Old', archivedAt: '2026-12-01T10:00:00.000Z' });
    useApi({ documents: [document] });
    renderDocument(document);

    expect(await screen.findByRole('region', { name: 'Archived document' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
  });

  it('says when the document does not exist', async () => {
    useApi();
    renderPage(DocumentPage, { pathname: DOCUMENT_PATHNAME, query: { documentId: 'missing' } });

    expect(await screen.findByText('Document not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the Knowledge Hub' }).getAttribute('href')).toBe('/knowledge');
  });
});
