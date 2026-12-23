import { StatusIndicator } from '../../../components/badge/status-indicator.js';
import { runStatusDisplay } from '../run-display.js';

export function RunStatus({ run }) {
  const { label, tone } = runStatusDisplay(run);
  return <StatusIndicator tone={tone} label={label} />;
}
