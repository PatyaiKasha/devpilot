// @vitest-environment jsdom
// The guard of unsaved form input, with a stand-in router. Real links and
// history are covered by e2e/unsaved-changes.spec.js.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ asPath: '/form', events: {}, push: null, beforePopState: null }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { UnsavedChangesProvider, useConfirmLeave, useUnsavedChanges } = await import(
  '../../src/unsaved-changes/unsaved-changes-provider.js'
);

let startRoute;
let popState;

beforeEach(() => {
  router.events = {
    on: (type, handler) => {
      if (type === 'routeChangeStart') startRoute = handler;
    },
    off: vi.fn(),
  };
  router.push = vi.fn();
  router.beforePopState = (handler) => {
    popState = handler;
  };
});

function Form({ changed, onClose }) {
  useUnsavedChanges(changed);
  const confirmLeave = useConfirmLeave();
  return <button onClick={() => confirmLeave(onClose)}>Close form</button>;
}

function renderForm(props) {
  const onClose = vi.fn();
  const tree = (next) => (
    <UnsavedChangesProvider>
      <Form onClose={onClose} {...next} />
    </UnsavedChangesProvider>
  );
  const view = render(tree(props));
  return { onClose, update: (next) => view.rerender(tree(next)) };
}

const question = () => screen.queryByRole('dialog', { name: 'Discard changes?' });
const answer = (name) => userEvent.click(screen.getByRole('button', { name }));
const unloadWarns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

describe('unsaved changes', () => {
  it('never asks while the form is unchanged', async () => {
    const { onClose } = renderForm({ changed: false });
    await answer('Close form');
    expect(onClose).toHaveBeenCalledOnce();
    expect(() => startRoute('/tasks')).not.toThrow();
    expect(popState({ as: '/tasks' })).toBe(true);
    expect(unloadWarns()).toBe(false);
    expect(question()).toBeNull();
  });

  it('asks before a changed form closes; Keep editing keeps it', async () => {
    const { onClose } = renderForm({ changed: true });
    await answer('Close form');
    expect(question()).not.toBeNull();
    await answer('Keep editing');
    expect(question()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    await answer('Close form');
    await answer('Discard changes');
    expect(onClose).toHaveBeenCalledOnce();
    expect(question()).toBeNull();
  });

  it('stops a navigation and repeats it only after Discard', async () => {
    renderForm({ changed: true });
    act(() => expect(() => startRoute('/tasks')).toThrow('Navigation stopped'));
    await answer('Keep editing');
    expect(router.push).not.toHaveBeenCalled();

    act(() => expect(() => startRoute('/tasks')).toThrow('Navigation stopped'));
    await answer('Discard changes');
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/tasks');
    expect(() => startRoute('/tasks')).not.toThrow();
  });

  it('undoes Back without the Navigation API and repeats it after Discard', async () => {
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
    renderForm({ changed: true });
    act(() => expect(popState({ as: '/tasks' })).toBe(false));
    expect(go).toHaveBeenLastCalledWith(1);
    // The browser arriving back at the form is not another attempt to leave.
    expect(popState({ as: '/form' })).toBe(false);
    expect(go).toHaveBeenCalledOnce();
    await answer('Discard changes');
    expect(go).toHaveBeenLastCalledWith(-1);
    go.mockRestore();
  });

  it('warns on unload only while there are changes', () => {
    const { update } = renderForm({ changed: true });
    expect(unloadWarns()).toBe(true);
    update({ changed: false });
    expect(unloadWarns()).toBe(false);
  });
});
