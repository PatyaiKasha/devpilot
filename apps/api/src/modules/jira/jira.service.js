import { invalidJiraIssue } from './jira.errors.js';
import { toJiraImport } from './jira.mapper.js';

const KEY = /^[A-Z][A-Z0-9_]{0,99}-[1-9][0-9]{0,17}$/;

/**
 * The issue key in what the owner typed: a key, or a link to an issue of
 * `site` (`/browse/KEY-1`, or a board with `?selectedIssue=KEY-1`). Null for
 * anything else, another site included: a link never gives the address to call.
 *
 * @param {string} text
 * @param {string} site
 */
export function parseIssueKey(text, site) {
  let key = text.trim();
  if (URL.canParse(key)) {
    const url = new URL(key);
    if (url.origin !== site) return null;
    key = url.searchParams.get('selectedIssue') ?? url.pathname.match(/^\/browse\/([^/]+)\/?$/)?.[1] ?? '';
  }
  key = key.toUpperCase();
  return KEY.test(key) ? key : null;
}

/**
 * The import of a task from Jira (contract §8.2, ADR-007). It only reads:
 * the owner checks the values in the form and saves the task as any other.
 *
 * @param {{ tasks: { findByJiraUrl: (ownerId: string, jiraUrl: string) => Promise<{ id: string, title: string } | null> },
 *   client: ReturnType<typeof import('./jira.client.js').createJiraClient> }} deps
 */
export function createJiraService({ tasks, client }) {
  return {
    async readIssue(actor, text) {
      const site = client.requireSite();
      const key = parseIssueKey(text, site);
      if (!key) throw invalidJiraIssue();
      const { task, notes } = toJiraImport(await client.getIssue(key), site);
      const existing = await tasks.findByJiraUrl(actor.id, task.jiraUrl);
      return { task, notes, existingTask: existing && { id: existing.id, title: existing.title } };
    },
  };
}
