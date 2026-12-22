// Writes the OpenAPI document of the real app to a file: by default the
// published docs/openapi.json. Builds the app without listening, a database or a real actor.
//
//   node scripts/export-openapi.js [output]   (default: docs/openapi.json)

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

const PUBLISHED = fileURLToPath(new URL('../../../docs/openapi.json', import.meta.url));
const output = process.argv[2] ? path.resolve(process.argv[2]) : PUBLISHED;

// The database client connects lazily and no request is served, so this URL
// is never used.
const config = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://openapi-export.invalid/unused',
});
const app = await buildApp({
  config,
  logger: false,
  // No request is served: the adapter is never called.
  authAdapter: { authenticate: async () => null },
});

try {
  await app.ready();
  await writeFile(output, `${JSON.stringify(app.swagger(), null, 2)}\n`);
  console.log(`OpenAPI document written to ${output}`);
} finally {
  await app.close();
}
