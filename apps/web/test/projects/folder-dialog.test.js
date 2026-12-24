// @vitest-environment jsdom
// Choosing the local folder of a project by browsing (contract §7.9), in the
// real project form.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProjectForm } from '../../src/features/projects/components/project-form.js';
import { EMPTY_FORM_VALUES } from '../../src/features/projects/project-form-values.js';

import { createFakeProjectsApi } from './fake-projects-api.js';

vi.mock('../../src/unsaved-changes/unsaved-changes-provider.js', () => ({ useUnsavedChanges: () => {} }));

const folder = (path, isGitWorkingTree = false, name = path.split('/').at(-1)) => ({ name, path, isGitWorkingTree });
const listing = (path, parentPath, folders = [], rest = {}) => ({
  path,
  parentPath,
  isGitWorkingTree: false,
  folders,
  truncated: false,
  ...rest,
});

const ONE_ROOT = {
  '': listing(null, null, [folder('/work', false, '/work')]),
  '/work': listing('/work', null, [folder('/work/app', true), folder('/work/group')]),
  '/work/app': listing('/work/app', '/work', [], { isGitWorkingTree: true }),
  '/work/group': listing('/work/group', '/work', [folder('/work/group/nested', true)]),
};
const TWO_ROOTS = {
  ...ONE_ROOT,
  '': listing(null, null, [folder('/other', false, '/other'), folder('/work', false, '/work')]),
};

let api;
afterEach(() => vi.unstubAllGlobals());

async function openDialog(folders, { localPath = '', disabled = false } = {}) {
  api = createFakeProjectsApi([], { folders });
  vi.stubGlobal('fetch', api.fetch);
  const onSubmit = vi.fn(async () => {});
  render(
    <ProjectForm
      initialValues={{ ...EMPTY_FORM_VALUES, name: 'App', localPath }}
      submitLabel="Save"
      onSubmit={onSubmit}
      disabled={disabled}
    />,
  );
  if (!disabled) await userEvent.click(screen.getByRole('button', { name: 'Browse…' }));
  return { onSubmit };
}

const field = () => screen.getByLabelText('Local folder');
const dialog = () => screen.getByRole('dialog', { name: 'Choose a local folder' });
const button = (name) => within(dialog()).getByRole('button', { name });
const openFolder = async (name) => userEvent.click(await within(dialog()).findByRole('button', { name }));
const choose = () => button('Choose this folder');

describe('Browsing for the local folder', () => {
  it('puts the chosen Git folder into the form and submits it', async () => {
    const { onSubmit } = await openDialog(ONE_ROOT);
    await openFolder('group');
    await within(dialog()).findByText('/work/group');
    expect(choose().disabled).toBe(true);
    await userEvent.click(button('Up'));
    await openFolder('app Git');
    await within(dialog()).findByText('No subfolders.');
    await userEvent.click(choose());

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field().value).toBe('/work/app');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Browse…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0].localPath).toBe('/work/app');
  });

  it('opens the only allowed folder at once, with nothing above it', async () => {
    await openDialog(ONE_ROOT);
    await within(dialog()).findByText('/work');
    expect(within(dialog()).queryByRole('button', { name: /^(Up|Allowed folders)$/ })).toBeNull();

    await openFolder('group');
    await within(dialog()).findByText('/work/group');
    await userEvent.click(button('Up'));
    await within(dialog()).findByText('/work');
    expect(within(dialog()).queryByRole('button', { name: /^(Up|Allowed folders)$/ })).toBeNull();
  });

  it('starts with the allowed folders when there are several, and leads back to them', async () => {
    await openDialog(TWO_ROOTS);
    await openFolder('/work');
    await within(dialog()).findByRole('button', { name: 'group' });
    await userEvent.click(button('Allowed folders'));
    expect(await within(dialog()).findByRole('button', { name: '/other' })).toBeTruthy();
    expect(choose().disabled).toBe(true);
  });

  it('leaves the field as it was when it is closed', async () => {
    await openDialog(ONE_ROOT, { localPath: '/work/old' });
    await openFolder('app Git');
    await userEvent.click(button('Cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field().value).toBe('/work/old');
  });

  it('keeps the focus in the dialog when another folder opens', async () => {
    await openDialog(ONE_ROOT);
    await openFolder('group');
    expect(document.activeElement).toBe(await within(dialog()).findByText('/work/group'));
  });

  it('shows a folder that cannot be opened, and the way back', async () => {
    await openDialog(TWO_ROOTS);
    await openFolder('/other');
    expect(await within(dialog()).findByRole('heading', { name: 'The folder could not be opened' })).toBeTruthy();
    expect(choose().disabled).toBe(true);
    await userEvent.click(button('Allowed folders'));
    expect(await within(dialog()).findByRole('button', { name: '/work' })).toBeTruthy();
  });

  it('tries again after a failure', async () => {
    await openDialog(TWO_ROOTS);
    await within(dialog()).findByRole('button', { name: '/work' });
    api.failNext('GET', /^\/project-folders$/, { status: 500, code: 'INTERNAL_ERROR' });
    await openFolder('/work');
    await userEvent.click(await within(dialog()).findByRole('button', { name: 'Try again' }));
    expect(await within(dialog()).findByRole('button', { name: 'group' })).toBeTruthy();
  });

  it('names the setting when no folder is allowed', async () => {
    await openDialog({ '': listing(null, null) });
    expect(await within(dialog()).findByText(/PROJECT_ROOTS/)).toBeTruthy();
  });

  it('says when the list is cut', async () => {
    await openDialog({ ...ONE_ROOT, '/work': { ...ONE_ROOT['/work'], truncated: true } });
    expect(await within(dialog()).findByText(/Only the first 500 folders/)).toBeTruthy();
  });

  it('is not available in a read-only form', async () => {
    await openDialog(ONE_ROOT, { disabled: true });
    expect(screen.getByRole('button', { name: 'Browse…' }).disabled).toBe(true);
  });
});
