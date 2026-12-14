// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, NetworkError } from '../../src/api/api-errors.js';
import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ErrorState } from '../../src/components/error-state/error-state.js';

describe('ErrorState', () => {
  it('shows the message for the error code and the request ID as an alert', () => {
    const error = new ApiError({ status: 404, code: 'PROJECT_NOT_FOUND', message: 'server text', requestId: 'req_42' });
    render(<ErrorState title="Could not load the project" error={error} />);

    const alert = screen.getByRole('alert');
    expect(screen.getByRole('heading', { level: 2, name: 'Could not load the project' })).toBeTruthy();
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.PROJECT_NOT_FOUND);
    expect(alert.textContent).not.toContain('server text');
    expect(screen.getByText('req_42').tagName).toBe('CODE');
  });

  it('omits the request ID line when there is none', () => {
    render(<ErrorState error={new Error('boom')} />);
    expect(screen.queryByText(/Request ID/)).toBeNull();
  });

  it('calls onRetry from the "Try again" button', async () => {
    const onRetry = vi.fn();
    render(<ErrorState error={new NetworkError({ requestId: 'req_1' })} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
