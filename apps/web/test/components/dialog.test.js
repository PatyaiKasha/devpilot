// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../../src/components/button/button.js';
import { ConfirmationDialog } from '../../src/components/dialog/confirmation-dialog.js';
import { Dialog } from '../../src/components/dialog/dialog.js';

// A page with a trigger button that opens a controlled Dialog.
function Harness({ onClose = () => {}, ...props }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Dialog
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Edit project"
        description="Change the name."
        footer={<Button>Save</Button>}
        {...props}
      >
        <input aria-label="Name" />
      </Dialog>
    </>
  );
}

async function openDialog(props) {
  render(<Harness {...props} />);
  const trigger = screen.getByRole('button', { name: 'Open' });
  trigger.focus();
  await userEvent.click(trigger);
  return { trigger, dialog: screen.getByRole('dialog') };
}

describe('Dialog', () => {
  it('opens as a modal named by its title and described by its description', async () => {
    const { dialog } = await openDialog();
    expect(dialog.open).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Edit project', description: 'Change the name.' })).toBe(dialog);
  });

  it('renders nothing inside while closed', () => {
    render(<Harness />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Edit project')).toBeNull();
  });

  it('moves focus to the first field of the body on open', async () => {
    await openDialog();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));
  });

  it('focuses the element marked data-autofocus first', async () => {
    await openDialog({ footer: <Button data-autofocus>Save</Button> });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }));
  });

  it('closes on Escape (cancel) and returns focus to the trigger', async () => {
    const onClose = vi.fn();
    const { trigger, dialog } = await openDialog({ onClose });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps itself open on cancel: the parent decides', async () => {
    const { dialog } = await openDialog();
    const event = new Event('cancel', { cancelable: true });
    fireEvent(dialog, event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('handles the Escape key itself, unless the content did', async () => {
    const onClose = vi.fn();
    await openDialog({ onClose });
    const composing = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true });
    fireEvent(document.activeElement, composing);
    expect(onClose).not.toHaveBeenCalled();
    // Prevented: the browser must not close the dialog on its own.
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    fireEvent(document.activeElement, escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes with the close button', async () => {
    const onClose = vi.fn();
    await openDialog({ onClose });
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on a click on the backdrop but not inside the box', async () => {
    const onClose = vi.fn();
    const { dialog } = await openDialog({ onClose });
    await userEvent.click(screen.getByText('Change the name.'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(dialog);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignores a drag that starts inside the box and ends on the backdrop', async () => {
    const onClose = vi.fn();
    const { dialog } = await openDialog({ onClose });
    fireEvent.pointerDown(screen.getByText('Change the name.'));
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores every close request when not dismissible', async () => {
    const onClose = vi.fn();
    const { dialog } = await openDialog({ onClose, dismissible: false });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await userEvent.click(dialog);
    expect(screen.getByRole('button', { name: 'Close' }).disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
  });

  it('is centered by default', async () => {
    const { dialog } = await openDialog();
    expect(dialog.className).not.toMatch(/side/);
  });

  it('shows as a side panel with placement="side"', async () => {
    const { dialog } = await openDialog({ placement: 'side' });
    expect(dialog.className).toMatch(/side/);
    expect(screen.getByRole('dialog', { name: 'Edit project' })).toBe(dialog);
  });

  it('closes the native dialog when unmounted while open', () => {
    const { unmount } = render(<Dialog open title="Edit project" onClose={() => {}} />);
    const close = vi.spyOn(screen.getByRole('dialog'), 'close');
    unmount();
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('ConfirmationDialog', () => {
  function renderConfirmation(props) {
    const handlers = { onConfirm: vi.fn(), onCancel: vi.fn() };
    render(
      <ConfirmationDialog
        open
        title="Archive project?"
        description="You can restore it later."
        confirmLabel="Archive"
        {...handlers}
        {...props}
      />,
    );
    return handlers;
  }

  it('starts focus on Cancel so Enter never confirms by accident', () => {
    renderConfirmation({ children: <a href="#details">Details</a> });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('confirms and cancels through its buttons', async () => {
    const { onConfirm, onCancel } = renderConfirmation();
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('cancels on Escape', () => {
    const { onCancel } = renderConfirmation();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('blocks closing and repeated confirms while pending', async () => {
    const { onConfirm, onCancel } = renderConfirmation({ pending: true });
    const confirm = screen.getByRole('button', { name: 'Archive' });
    expect(confirm.getAttribute('aria-busy')).toBe('true');
    await userEvent.click(confirm);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
