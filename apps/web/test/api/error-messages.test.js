import { ERROR_CODES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError, InvalidResponseError, NetworkError } from '../../src/api/api-errors.js';
import { describeError, ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';

describe('ERROR_CODE_MESSAGES', () => {
  it('has a message for every contract error code and nothing else', () => {
    expect(Object.keys(ERROR_CODE_MESSAGES).sort()).toEqual(Object.keys(ERROR_CODES).sort());
  });
});

describe('describeError', () => {
  it('chooses the message by code, not by the server text', () => {
    const error = new ApiError({ status: 409, code: 'ALREADY_ARCHIVED', message: 'server text', requestId: 'req_1' });
    expect(describeError(error)).toEqual({ message: ERROR_CODE_MESSAGES.ALREADY_ARCHIVED, requestId: 'req_1' });
  });

  it('describes network and invalid-response failures with their request ID', () => {
    expect(describeError(new NetworkError({ requestId: 'req_n' }))).toEqual({
      message: expect.stringContaining('could not be reached'),
      requestId: 'req_n',
    });
    expect(describeError(new InvalidResponseError('x', { status: 502, requestId: 'req_i' }))).toEqual({
      message: expect.stringContaining('unexpected response'),
      requestId: 'req_i',
    });
  });

  it('falls back to a generic message without a request ID for other errors', () => {
    expect(describeError(new Error('boom'))).toEqual({ message: 'Something went wrong. Try again.', requestId: null });
  });
});
