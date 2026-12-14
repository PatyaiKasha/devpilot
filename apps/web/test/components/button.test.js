// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../../src/components/button/button.js';
import { IconButton } from '../../src/components/button/icon-button.js';

describe('Button', () => {
  it('is a non-submitting button by default and calls onClick', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveProperty('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('keeps type="submit" when asked', () => {
    render(<Button type="submit">Create</Button>);
    expect(screen.getByRole('button', { name: 'Create' })).toHaveProperty('type', 'submit');
  });

  it('is disabled and busy while loading, and ignores clicks', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is reachable with Tab and activated with Enter and Space', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('forwards ref and extra props', () => {
    const ref = { current: null };
    render(
      <Button ref={ref} aria-describedby="hint">
        Save
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Save' }));
    expect(ref.current.getAttribute('aria-describedby')).toBe('hint');
  });
});

describe('IconButton', () => {
  it('uses the label as accessible name and tooltip and hides the icon', () => {
    render(
      <IconButton label="Close">
        <svg data-testid="icon" />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button.title).toBe('Close');
    expect(screen.getByTestId('icon').parentElement.getAttribute('aria-hidden')).toBe('true');
  });

  it('refuses to render without a label', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<IconButton>x</IconButton>)).toThrow('IconButton needs a label');
    vi.restoreAllMocks();
  });
});
