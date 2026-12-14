// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_TOAST_DURATION, ToastProvider, useToast } from '../../src/components/toast/toast-provider.js';

// Exposes the toast API to the test once rendered.
const captured = {};
function Capture() {
  const api = useToast();
  useEffect(() => {
    captured.api = api;
  });
  return null;
}

function renderProvider() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>,
  );
  return screen.getByRole('region', { name: 'Notifications' });
}

function show(options) {
  let id;
  act(() => {
    id = captured.api.show(options);
  });
  return id;
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows a toast as a status in a polite live region', () => {
    const region = renderProvider();
    show({ title: 'Project created', description: 'DevPilot', tone: 'success' });
    expect(region.querySelector('[aria-live="polite"]')).toBeTruthy();
    const toast = within(region).getByRole('status');
    expect(toast.textContent).toContain('Project created');
    expect(toast.textContent).toContain('DevPilot');
  });

  it('dismisses itself after the default duration', () => {
    const region = renderProvider();
    show({ title: 'Saved' });
    act(() => vi.advanceTimersByTime(DEFAULT_TOAST_DURATION - 1));
    expect(within(region).queryByText('Saved')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(within(region).queryByText('Saved')).toBeNull();
  });

  it('announces danger toasts as alerts and keeps them until dismissed', () => {
    const region = renderProvider();
    show({ title: 'Could not save' });
    show({ title: 'Request failed', tone: 'danger' });
    act(() => vi.advanceTimersByTime(DEFAULT_TOAST_DURATION * 10));
    expect(within(region).getByRole('alert').textContent).toContain('Request failed');
    expect(within(region).queryByText('Could not save')).toBeNull();
  });

  it('is dismissed with its button', () => {
    const region = renderProvider();
    show({ title: 'Saved', duration: null });
    fireEvent.click(within(region).getByRole('button', { name: 'Dismiss' }));
    expect(within(region).queryByText('Saved')).toBeNull();
  });

  it('is dismissed by id', () => {
    const region = renderProvider();
    const id = show({ title: 'Saved', duration: null });
    act(() => captured.api.dismiss(id));
    expect(within(region).queryByText('Saved')).toBeNull();
  });

  it('pauses the timer while focused or hovered', () => {
    const region = renderProvider();
    show({ title: 'Saved' });
    const toast = within(region).getByRole('status');
    fireEvent.focus(within(toast).getByRole('button', { name: 'Dismiss' }));
    act(() => vi.advanceTimersByTime(DEFAULT_TOAST_DURATION * 2));
    expect(within(region).queryByText('Saved')).toBeTruthy();
    fireEvent.blur(within(toast).getByRole('button', { name: 'Dismiss' }));
    fireEvent.pointerEnter(toast);
    act(() => vi.advanceTimersByTime(DEFAULT_TOAST_DURATION * 2));
    expect(within(region).queryByText('Saved')).toBeTruthy();
    fireEvent.pointerLeave(toast);
    act(() => vi.advanceTimersByTime(DEFAULT_TOAST_DURATION));
    expect(within(region).queryByText('Saved')).toBeNull();
  });

  it('keeps at most five toasts, dropping the oldest', () => {
    const region = renderProvider();
    for (let index = 1; index <= 6; index += 1) show({ title: `Toast ${index}`, duration: null });
    expect(within(region).getAllByRole('status')).toHaveLength(5);
    expect(within(region).queryByText('Toast 1')).toBeNull();
  });

  it('throws when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Capture />)).toThrow('useToast must be used inside <ToastProvider>');
    vi.restoreAllMocks();
  });
});
