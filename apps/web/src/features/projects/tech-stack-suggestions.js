// The names the Tech stack field suggests. They only help with typing: any
// other name is valid (contract §7.1).

/** Common technologies, spelled as their projects spell them. More popular ones first where names start alike. */
export const COMMON_TECHNOLOGIES = Object.freeze([
  // Languages
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Go', 'Rust', 'C', 'C++', 'C#', 'PHP', 'Ruby', 'Swift', 'Dart',
  'Scala', 'Elixir', 'Lua', 'R', 'SQL', 'Bash', 'HTML', 'CSS', 'Sass',
  // Web
  'React', 'Next.js', 'Vue', 'Nuxt', 'Angular', 'Svelte', 'SvelteKit', 'Astro', 'Solid', 'Remix', 'React Router', 'Redux',
  'Zustand', 'TanStack Query', 'Tailwind CSS', 'CSS Modules', 'Bootstrap', 'Material UI', 'shadcn/ui', 'Three.js', 'D3.js',
  'Vite', 'webpack', 'esbuild', 'Turborepo', 'Storybook',
  // Mobile and desktop
  'React Native', 'Expo', 'Flutter', 'SwiftUI', 'Jetpack Compose', 'Electron', 'Tauri', 'Qt',
  // Server
  'Node.js', 'Deno', 'Bun', 'Express', 'Fastify', 'NestJS', 'Hono', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Laravel',
  'Symfony', 'Ruby on Rails', 'ASP.NET Core', '.NET', 'GraphQL', 'REST', 'gRPC', 'tRPC', 'WebSocket', 'OpenAPI', 'Zod',
  // Data
  'PostgreSQL', 'MySQL', 'MariaDB', 'SQLite', 'MongoDB', 'Redis', 'Elasticsearch', 'ClickHouse', 'DynamoDB', 'Prisma',
  'Drizzle', 'TypeORM', 'SQLAlchemy', 'Supabase', 'Firebase', 'Kafka', 'RabbitMQ',
  // Tools and infrastructure
  'pnpm', 'npm', 'Yarn', 'ESLint', 'Prettier', 'Stylelint', 'Vitest', 'Jest', 'Playwright', 'Cypress', 'Testing Library',
  'pytest', 'Git', 'GitHub Actions', 'GitLab CI', 'Docker', 'Podman', 'Kubernetes', 'Terraform', 'Ansible', 'Nginx', 'Caddy',
  'Linux', 'AWS', 'Google Cloud', 'Azure', 'Vercel', 'Netlify', 'Cloudflare Workers',
  // AI and data science
  'Claude API', 'OpenAI API', 'MCP', 'LangChain', 'Ollama', 'PyTorch', 'TensorFlow', 'scikit-learn', 'NumPy', 'pandas',
  'Jupyter',
]);

/**
 * The names in the tech stacks of `projects`, the most used first, then the
 * common ones. Names that differ only in case appear once, in the spelling
 * the projects use most.
 */
export function techStackSuggestions(projects) {
  const uses = new Map();
  for (const name of projects.flatMap((project) => project.techStack)) {
    // The field separates names with commas, so it cannot hold such a name.
    if (!name.includes(',')) uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  const used = [...uses].toSorted((a, b) => b[1] - a[1]).map(([name]) => name);

  const byLowerCase = new Map();
  for (const name of [...used, ...COMMON_TECHNOLOGIES]) {
    if (!byLowerCase.has(name.toLowerCase())) byLowerCase.set(name.toLowerCase(), name);
  }
  return [...byLowerCase.values()];
}
