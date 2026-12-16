import { StatusIndicator } from '../../../components/badge/status-indicator.js';
import { statusDisplay } from '../task-display.js';

/** A task's status (contract §6) as a dot and its text label. */
export function TaskStatus({ status, ...props }) {
  const { tone, label } = statusDisplay(status);
  return <StatusIndicator tone={tone} label={label} {...props} />;
}
