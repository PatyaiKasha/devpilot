// The names the Tech stack field suggests. They only help with typing: any
// other name is valid (contract §7.1).
import { addNames, namesByUse } from '../../components/form/list-text.js';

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
  return addNames(namesByUse(projects.map((project) => project.techStack)), COMMON_TECHNOLOGIES);
}
