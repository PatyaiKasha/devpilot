// 16px line icons for the shell: navigation, sidebar toggle and theme.
// Decorative: the link or control that holds one carries the label.

function Icon({ children }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function OverviewIcon() {
  return (
    <Icon>
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    </Icon>
  );
}

export function ProjectsIcon() {
  return (
    <Icon>
      <path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
    </Icon>
  );
}

export function TasksIcon() {
  return (
    <Icon>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <path d="M5.5 8l1.75 1.75L10.5 6.5" />
    </Icon>
  );
}

export function AgentsIcon() {
  return (
    <Icon>
      <rect x="3" y="5" width="10" height="8" rx="2" />
      <path d="M8 2.5V5M6 8.5v1M10 8.5v1" />
    </Icon>
  );
}

export function RunsIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M6.75 5.75v4.5L10.25 8z" />
    </Icon>
  );
}

export function ModelsIcon() {
  return (
    <Icon>
      <path d="M8 2l5.5 3L8 8 2.5 5z" />
      <path d="M2.5 8L8 11l5.5-3M2.5 11L8 14l5.5-3" />
    </Icon>
  );
}

export function ToolsIcon() {
  return (
    <Icon>
      <path d="M9.5 3a3 3 0 0 0 3.4 4L8 11.9 5.6 14.3a1.2 1.2 0 0 1-1.7-1.7L6.3 10.2 11.1 5.4a3 3 0 0 0-1.6-2.4z" />
    </Icon>
  );
}

export function KnowledgeIcon() {
  return (
    <Icon>
      <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2H13v10H4.5A1.5 1.5 0 0 0 3 13.5z" />
      <path d="M3 13.5A1.5 1.5 0 0 0 4.5 15H13v-3" />
    </Icon>
  );
}

export function SidebarIcon() {
  return (
    <Icon>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5v11" />
    </Icon>
  );
}

export function SystemThemeIcon() {
  return (
    <Icon>
      <rect x="2" y="2.5" width="12" height="8.5" rx="1.5" />
      <path d="M5.5 13.5h5M8 11v2.5" />
    </Icon>
  );
}

export function LightThemeIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="2.75" />
      <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.06 1.06M11.54 11.54l1.06 1.06M3.4 12.6l1.06-1.06M11.54 4.46l1.06-1.06" />
    </Icon>
  );
}

export function DarkThemeIcon() {
  return (
    <Icon>
      <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z" />
    </Icon>
  );
}
