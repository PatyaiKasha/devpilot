import { describeError } from '../../api/error-messages.js';
import { Button } from '../button/button.js';
import { classNames } from '../class-names.js';

import styles from './error-state.module.css';

/**
 * Shows a failed API request in place of the content it should have loaded:
 * a message chosen by error code (never the server's text) and the request
 * ID for support. `onRetry` adds a "Try again" button.
 */
export function ErrorState({ error, title = 'Something went wrong', onRetry, headingLevel = 2, className, ...props }) {
  const Heading = `h${headingLevel}`;
  const { message, requestId } = describeError(error);
  return (
    <div role="alert" className={classNames(styles.errorState, className)} {...props}>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.message}>{message}</p>
      {requestId ? (
        <p className={styles.requestId}>
          Request ID: <code className={styles.code}>{requestId}</code>
        </p>
      ) : null}
      {onRetry ? (
        <div className={styles.action}>
          <Button onClick={onRetry}>Try again</Button>
        </div>
      ) : null}
    </div>
  );
}
