// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from '../../src/components/badge/badge.js';
import { StatusIndicator } from '../../src/components/badge/status-indicator.js';

describe('Badge', () => {
  it('renders its text', () => {
    render(<Badge tone="danger">Urgent</Badge>);
    expect(screen.getByText('Urgent')).toBeTruthy();
  });
});

describe('StatusIndicator', () => {
  it('shows the label as text and hides the colored dot', () => {
    const { container } = render(<StatusIndicator tone="success" label="Active" />);
    expect(screen.getByText('Active')).toBeTruthy();
    const hidden = container.querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    expect(hidden[0].textContent).toBe('');
    expect(container.textContent).toBe('Active');
  });
});
