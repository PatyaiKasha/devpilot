import {
  AgentsIcon,
  KnowledgeIcon,
  ModelsIcon,
  OverviewIcon,
  ProjectsIcon,
  RunsIcon,
  TasksIcon,
  ToolsIcon,
} from '../components/icons/shell-icons.js';

/**
 * Primary navigation: the MVP routes (MVP plan §7), grouped as in Product
 * Blueprint §4, and Runs (agent executions, ADR-005). Later modules (Sessions, Workflows, Integrations, Analytics)
 * are not listed until they exist.
 */
export const NAVIGATION = [
  {
    label: 'Workspace',
    items: [
      { href: '/', label: 'Overview', icon: OverviewIcon },
      { href: '/projects', label: 'Projects', icon: ProjectsIcon },
      { href: '/tasks', label: 'Tasks', icon: TasksIcon },
    ],
  },
  {
    label: 'AI Development',
    items: [
      { href: '/agents', label: 'Agents', icon: AgentsIcon },
      { href: '/runs', label: 'Runs', icon: RunsIcon },
      { href: '/models', label: 'AI Models', icon: ModelsIcon },
      { href: '/tools', label: 'AI Tools', icon: ToolsIcon },
    ],
  },
  {
    label: 'Resources',
    items: [{ href: '/knowledge', label: 'Knowledge Hub', icon: KnowledgeIcon }],
  },
];

/**
 * How a navigation item relates to the current route (`router.pathname`, the
 * page pattern such as `/projects/[projectId]`): `page` on the item's own
 * page, `section` on a page below it, otherwise null. `/` matches only itself.
 */
export function navItemState(href, pathname) {
  if (pathname === href) return 'page';
  if (href !== '/' && pathname.startsWith(`${href}/`)) return 'section';
  return null;
}

// Breadcrumb trail for each page pattern. A crumb's `href` is a page pattern:
// `[param]` segments are filled from the router query.
const PROJECT = { label: 'Project', href: '/projects/[projectId]' };
const PROJECTS = { label: 'Projects', href: '/projects' };
const KNOWLEDGE_HUB = { label: 'Knowledge Hub', href: '/knowledge' };
const AGENTS = { label: 'Agents', href: '/agents' };
const RUNS = { label: 'Runs', href: '/runs' };
const TRAILS = {
  '/': [{ label: 'Overview', href: '/' }],
  '/projects': [PROJECTS],
  '/projects/new': [PROJECTS, { label: 'New project', href: '/projects/new' }],
  '/projects/[projectId]': [PROJECTS, PROJECT],
  '/projects/[projectId]/tasks': [PROJECTS, PROJECT, { label: 'Tasks', href: '/projects/[projectId]/tasks' }],
  '/projects/[projectId]/knowledge': [
    PROJECTS,
    PROJECT,
    { label: 'Knowledge', href: '/projects/[projectId]/knowledge' },
  ],
  '/projects/[projectId]/settings': [
    PROJECTS,
    PROJECT,
    { label: 'Settings', href: '/projects/[projectId]/settings' },
  ],
  '/tasks': [{ label: 'Tasks', href: '/tasks' }],
  '/agents': [AGENTS],
  '/agents/new': [AGENTS, { label: 'New profile', href: '/agents/new' }],
  '/agents/[profileId]': [AGENTS, { label: 'Profile', href: '/agents/[profileId]' }],
  '/runs': [RUNS],
  '/runs/new': [RUNS, { label: 'New run', href: '/runs/new' }],
  '/runs/[executionId]': [RUNS, { label: 'Run', href: '/runs/[executionId]' }],
  '/models': [{ label: 'AI Models', href: '/models' }],
  '/tools': [{ label: 'AI Tools', href: '/tools' }],
  '/knowledge': [KNOWLEDGE_HUB],
  '/knowledge/new': [KNOWLEDGE_HUB, { label: 'New document', href: '/knowledge/new' }],
  '/knowledge/[documentId]': [KNOWLEDGE_HUB, { label: 'Document', href: '/knowledge/[documentId]' }],
  '/search': [{ label: 'Search', href: '/search' }],
};

/**
 * The breadcrumbs for a page: `[{ label, href }]`, the last one being the
 * current page. `href` is a Next.js URL object (`{ pathname, query }`): Link
 * fills the `[param]` segments from `query`, so no URL is built by hand from
 * route input. Unknown pages (404) get an empty trail.
 */
export function breadcrumbsFor(pathname, query = {}) {
  const trail = TRAILS[pathname] ?? [];
  return trail.map(({ label, href }) => {
    const params = [...href.matchAll(/\[(\w+)\]/g)].map(([, name]) => name);
    const crumbQuery = Object.fromEntries(params.map((name) => [name, String(query[name] ?? '')]));
    return { label, href: { pathname: href, query: crumbQuery } };
  });
}
