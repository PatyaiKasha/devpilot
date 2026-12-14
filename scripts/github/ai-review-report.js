#!/usr/bin/env node
// Formats the structured output from `anthropics/claude-code-action`, posts or
// updates a sticky PR comment, writes the workflow step summary, and exits 1
// when the review did not pass.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { upsertComment } from './lib.js';

export const MARKER = '<!-- ai-review -->';

export function formatReview(json) {
  let parsed = json;
  if (typeof json === 'string') {
    if (!json.trim()) {
      parsed = null;
    } else {
      try {
        parsed = JSON.parse(json);
      } catch {
        parsed = null;
      }
    }
  }

  const valid =
    parsed &&
    typeof parsed === 'object' &&
    (parsed.verdict === 'pass' || parsed.verdict === 'block') &&
    typeof parsed.summary === 'string' &&
    Array.isArray(parsed.blocking) &&
    Array.isArray(parsed.suggestions);

  if (!valid) {
    return {
      pass: false,
      markdown: `${MARKER}\n### AI Review: Failed\n\nAI review produced no verdict.\n`,
    };
  }

  const pass = parsed.verdict === 'pass' && parsed.blocking.length === 0;
  const heading = pass ? 'PASS' : 'BLOCK';
  const blockingLines =
    parsed.blocking.length > 0
      ? parsed.blocking
          .map((item) => {
            const loc = item.line ? `\`${item.file}:${item.line}\`` : `\`${item.file}\``;
            return `- ${loc}: ${item.problem}`;
          })
          .join('\n')
      : '- None';
  const suggestionLines =
    parsed.suggestions.length > 0 ? parsed.suggestions.map((s) => `- ${s}`).join('\n') : '- None';

  const markdown = [
    MARKER,
    `### AI Review: ${heading}`,
    '',
    parsed.summary,
    '',
    '**Blocking issues:**',
    blockingLines,
    '',
    '**Suggestions:**',
    suggestionLines,
    '',
  ].join('\n');

  return { pass, markdown };
}

function main() {
  const repo = process.env.REPO;
  const prNumber = Number(process.env.PR);
  if (!repo || !Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error('REPO and a valid numeric PR are required');
  }

  const { pass, markdown } = formatReview(process.env.REVIEW_JSON ?? '');
  upsertComment(repo, prNumber, MARKER, markdown);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  }
  if (!pass) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
