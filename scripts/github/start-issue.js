#!/usr/bin/env node
// Starts work on an issue: checks it, updates Project #1, links the slice
// epic, creates the branch.
// Usage: node scripts/github/start-issue.js <N> [--branch <name>] [--dry-run]
import { PROJECT, branchName, gh, git, repoSlug, sliceOf } from './lib.js';

// Short errors (gh's first line) instead of a stack trace.
process.on('uncaughtException', (error) => {
  console.error(`✗ ${error.message}`);
  process.exit(1);
});

const number = Number(process.argv[2]);
const dryRun = process.argv.includes('--dry-run');
const branchArg = process.argv[process.argv.indexOf('--branch') + 1];
const branchOverride = process.argv.includes('--branch') ? branchArg : null;
if (!Number.isInteger(number) || number <= 0) {
  console.error('Usage: node scripts/github/start-issue.js <issue-number> [--branch <name>] [--dry-run]');
  process.exit(1);
}

const repo = repoSlug();
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
const step = (message) => console.log(`${dryRun ? '[dry-run] ' : ''}✓ ${message}`);

// 1. The issue must be open and not blocked by open issues.
const issue = gh(['issue', 'view', String(number), '-R', repo, '--json', 'number,title,state,labels,id'], { json: true });
if (issue.state !== 'OPEN') fail(`#${number} is ${issue.state.toLowerCase()}`);
const blockers = gh(['api', `repos/${repo}/issues/${number}/dependencies/blocked_by?per_page=100`], { json: true }).filter(
  (b) => b.state === 'open',
);
if (blockers.length > 0) {
  fail(`#${number} is blocked by open ${blockers.map((b) => `#${b.number} (${b.title})`).join(', ')}`);
}
console.log(`#${number}: ${issue.title}`);

// 2. Working tree must be clean; start from an up-to-date main.
if (git('status', '--porcelain') && !dryRun) fail('the working tree has uncommitted changes');
const branch = branchOverride ?? branchName(number, issue.title);
if (git('branch', '--list', branch)) fail(`branch ${branch} already exists`);

// 3. Project #1: add if missing, Status = In Progress, Slice from the label.
const slice = sliceOf(issue.labels);
const fields = gh(['project', 'field-list', PROJECT.number, '--owner', PROJECT.owner, '--format', 'json'], {
  json: true,
}).fields;
const projectId = gh(['project', 'view', PROJECT.number, '--owner', PROJECT.owner, '--format', 'json', '--jq', '.id']).trim();
const items = gh(
  ['project', 'item-list', PROJECT.number, '--owner', PROJECT.owner, '--format', 'json', '--limit', '1000'],
  { json: true },
).items;
let itemId = items.find((it) => it.content?.number === number && it.content?.repository === repo)?.id;
if (!itemId) {
  if (!dryRun) {
    const url = `https://github.com/${repo}/issues/${number}`;
    itemId = gh(['project', 'item-add', PROJECT.number, '--owner', PROJECT.owner, '--url', url, '--format', 'json'], {
      json: true,
    }).id;
  }
  step('added to the project');
}
const setOption = (fieldName, optionName) => {
  const field = fields.find((f) => f.name === fieldName);
  const option = field?.options?.find((o) => o.name === optionName);
  if (!option) fail(`project field ${fieldName} has no option ${optionName}`);
  if (!dryRun) {
    gh(['project', 'item-edit', '--id', itemId, '--project-id', projectId, '--field-id', field.id,
      '--single-select-option-id', option.id]);
  }
  step(`${fieldName} = ${optionName}`);
};
setOption('Status', 'In Progress');
if (slice) setOption('Slice', slice);
else console.log('! no slice:* label, Slice not set');

// 4. Parent epic: the open "S<k> — … (epic)" issue of the same slice.
let parent = null;
try {
  parent = gh(['api', `repos/${repo}/issues/${number}/parent`], { json: true });
} catch {
  // 404: no parent yet
}
if (parent) {
  console.log(`✓ sub-issue of #${parent.number}`);
} else if (slice) {
  const epic = gh(
    ['issue', 'list', '-R', repo, '--state', 'all', '--label', 'type:epic', '--label', `slice:${slice}`, '--json', 'number,title'],
    { json: true },
  )[0];
  if (epic) {
    if (!dryRun) {
      const id = gh(['api', `repos/${repo}/issues/${number}`, '--jq', '.id']).trim();
      gh(['api', '-X', 'POST', `repos/${repo}/issues/${epic.number}/sub_issues`, '-F', `sub_issue_id=${id}`]);
    }
    step(`linked as a sub-issue of epic #${epic.number}`);
  } else {
    console.log(`! no epic found for ${slice}`);
  }
}

// 5. Branch from an up-to-date main.
if (!dryRun) {
  git('switch', '-q', 'main');
  git('pull', '-q', '--ff-only');
  git('switch', '-q', '-c', branch);
}
step(`branch ${branch} from main`);
