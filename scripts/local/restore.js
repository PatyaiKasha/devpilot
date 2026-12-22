// `pnpm local:restore <dump>`: replaces the data of the installation with a
// dump. Without an argument it lists the dumps.
import { existsSync } from 'node:fs';
import path from 'node:path';

import { listDumps } from './backups.js';
import { InstallError, loadSettings } from './config.js';
import { assertNotRunning } from './health.js';
import { prepareRestoredDatabase } from './migrations.js';
import { restoreDatabase, startPostgres } from './postgres.js';
import { main } from './run.js';

/** A path, relative to where the user is, or the name of a dump in the backups folder. */
function findDump(argument, { backupsDir }) {
  // pnpm runs scripts in the repository root and keeps the user's folder in INIT_CWD.
  const candidates = [path.resolve(process.env.INIT_CWD ?? process.cwd(), argument), path.join(backupsDir, argument)];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (!file) throw new InstallError(`There is no file ${argument}, here or in ${backupsDir}`);
  return file;
}

function printDumps({ backupsDir, copyDir, database }) {
  for (const dir of [backupsDir, copyDir].filter(Boolean)) {
    console.log(`\n${dir}`);
    const dumps = listDumps(dir, database.name);
    if (dumps.length === 0) console.log('  no dumps');
    for (const { name, time } of dumps) console.log(`  ${name}  (${new Date(time).toLocaleString()})`);
  }
}

await main(async () => {
  const settings = loadSettings();
  const argument = process.argv[2];
  if (!argument) {
    console.log('Usage: pnpm local:restore <file or name of a dump>');
    printDumps(settings);
    return;
  }
  const file = findDump(argument, settings);
  if (!settings.engine) throw new InstallError('DevPilot is not installed completely. Run: pnpm local:install');
  await assertNotRunning(settings);
  startPostgres(settings.engine);

  console.log(`\nRestoring ${file}`);
  const previous = restoreDatabase(settings, file, {
    prepare: (databaseName) => prepareRestoredDatabase(settings, databaseName),
  });
  console.log('\nRestored. Start DevPilot with: pnpm local:start');
  if (previous) console.log(`The data from before is in ${previous}\nTo go back: pnpm local:restore ${path.basename(previous)}`);
});
