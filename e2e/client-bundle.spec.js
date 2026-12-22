// No server-side secret reaches the browser (issue #55): the web build runs
// with recognizable values in server-only variables (playwright.config.js),
// and none of them may appear in the files that Next.js serves to clients.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { API_BASE_URL, SERVER_SECRET_CANARIES } from './servers.js';

const BUILD_DIR = fileURLToPath(new URL('../apps/web/.next/', import.meta.url));

/** Files under `directory` of the build whose name matches `pattern`. */
async function buildFiles(directory, pattern) {
  const entries = await readdir(path.join(BUILD_DIR, directory), { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

test('the client bundle and prerendered pages contain no server-side secrets', async () => {
  const scripts = await buildFiles('static', /./);
  const pages = await buildFiles('server/pages', /\.(html|json)$/);
  expect(pages.length).toBeGreaterThan(0);

  const contents = await Promise.all([...scripts, ...pages].map((file) => readFile(file, 'utf8')));
  const output = contents.join('\n');

  // A public value is found, so the search looks at the right files.
  expect(output.includes(API_BASE_URL)).toBe(true);
  for (const [name, value] of Object.entries(SERVER_SECRET_CANARIES)) {
    expect(output.includes(value), `${name} is in the client bundle`).toBe(false);
  }
});

test('pages are served with security headers', async ({ request }) => {
  const response = await request.get('/');
  const headers = response.headers();
  expect(headers['content-security-policy']).toBe("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-powered-by']).toBeUndefined();
});
