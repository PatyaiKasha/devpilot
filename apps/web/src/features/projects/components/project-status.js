import { StatusIndicator } from '../../../components/badge/status-indicator.js';

const STATUS = {
  active: { tone: 'success', label: 'Active' },
  archived: { tone: 'neutral', label: 'Archived' },
};

/** A project's status (contract §6) as a dot and its text label. */
export function ProjectStatus({ status, ...props }) {
  const { tone, label } = STATUS[status] ?? { tone: 'neutral', label: status };
  return <StatusIndicator tone={tone} label={label} {...props} />;
}
