/**
 * Why a run ended without success: a code of contract §7.8 and a message of
 * our own. CLI output never goes into it: it can hold account details.
 */
export class ExecutionFailure extends Error {
  name = 'ExecutionFailure';

  constructor(code, message, { retryAt = null } = {}) {
    super(message);
    this.code = code;
    this.retryAt = retryAt;
  }
}
