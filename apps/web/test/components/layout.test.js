// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from '../../src/components/button/button.js';
import { EmptyState } from '../../src/components/empty-state/empty-state.js';
import { PageHeader } from '../../src/components/page-header/page-header.js';
import { Skeleton } from '../../src/components/skeleton/skeleton.js';

describe('PageHeader', () => {
  it('renders the title as the page heading with description and actions', () => {
    render(
      <PageHeader
        title="Projects"
        description="Everything you are building."
        actions={<Button variant="primary">New project</Button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Projects' })).toBeTruthy();
    expect(screen.getByText('Everything you are building.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy();
  });
});

describe('EmptyState', () => {
  it('renders a heading at the requested level, the description and the action', () => {
    render(
      <EmptyState
        headingLevel={3}
        icon={<svg data-testid="icon" />}
        title="No projects yet"
        description="Create your first project."
        action={<Button>New project</Button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'No projects yet' })).toBeTruthy();
    expect(screen.getByText('Create your first project.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy();
    expect(screen.getByTestId('icon').parentElement.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('Skeleton', () => {
  it('is hidden from assistive technology', () => {
    const { container } = render(<Skeleton variant="block" width="200px" />);
    const skeleton = container.firstElementChild;
    expect(skeleton.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton.style.width).toBe('200px');
  });

  it('renders the requested number of text lines', () => {
    const { container } = render(<Skeleton lines={3} />);
    expect(container.firstElementChild.getAttribute('aria-hidden')).toBe('true');
    expect(container.firstElementChild.children).toHaveLength(3);
  });
});
