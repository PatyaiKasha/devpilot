import { dateOnlySchema } from '@devpilot/contracts';
import { z } from 'zod';

import { readJson } from '../../common/read-json.js';

import { jiraAccessRefused, jiraIssueNotFound, jiraNotConfigured, jiraRateLimited, jiraUnavailable } from './jira.errors.js';

/** The only address this client calls: tokens with scopes work here, not on the address of the site (ADR-007). */
const API_ORIGIN = 'https://api.atlassian.com';
const TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const FIELDS = ['summary', 'description', 'priority', 'duedate', 'labels'];

/** The settings by the names the owner sees in the env file. */
const SETTINGS = {
  site: 'DEVPILOT_JIRA_SITE',
  cloudId: 'DEVPILOT_JIRA_CLOUD_ID',
  email: 'DEVPILOT_JIRA_EMAIL',
  token: 'DEVPILOT_JIRA_TOKEN',
};

/** Fields that the site hides in the project are missing from the answer. */
const issueSchema = z.object({
  key: z.string().regex(/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/),
  fields: z.object({
    summary: z.string().trim().min(1),
    description: z.object({ type: z.literal('doc'), content: z.array(z.unknown()) }).nullish(),
    priority: z.object({ name: z.string() }).nullish(),
    duedate: dateOnlySchema.nullish(),
    labels: z.array(z.string()).nullish(),
  }),
});

/**
 * Reads issues from the Jira Cloud REST API v3 (ADR-007). Read-only: it sends
 * nothing but GET. Failures are `ApiError`s that never contain the token.
 *
 * @param {{ site?: string | null, cloudId?: string | null, email?: string | null, token?: string | null }} settings
 * @param {{ fetch?: typeof fetch, timeoutMs?: number }} [options]
 */
export function createJiraClient(settings, { fetch = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const missing = Object.keys(SETTINGS)
    .filter((key) => !settings[key])
    .map((key) => SETTINGS[key]);
  const { site, cloudId, email, token } = settings;

  return {
    /** The address of the configured site, or an error that names the missing settings. */
    requireSite() {
      if (missing.length > 0) throw jiraNotConfigured(missing);
      return site;
    },

    /**
     * One issue under its current key: a moved issue is found by its old one.
     *
     * @param {string} key Checked by the caller: only a key ever gets into the address.
     */
    async getIssue(key) {
      if (missing.length > 0) throw jiraNotConfigured(missing);
      const url = new URL(`/ex/jira/${cloudId}/rest/api/3/issue/${encodeURIComponent(key)}`, API_ORIGIN);
      url.searchParams.set('fields', FIELDS.join(','));
      let failure;
      try {
        const response = await fetch(url.href, {
          headers: {
            Accept: 'application/json',
            Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`,
          },
          // A redirect counts as an unexpected answer: the token goes to one address only.
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) {
          const issue = issueSchema.parse(await readJson(response, MAX_BODY_BYTES));
          return { key: issue.key, ...issue.fields };
        }
        await response.body?.cancel();
        if (response.status === 404) failure = jiraIssueNotFound();
        else if ([401, 403].includes(response.status)) failure = jiraAccessRefused();
        else if (response.status === 429) failure = jiraRateLimited();
        else failure = jiraUnavailable(new Error(`Jira answered ${response.status}`));
      } catch (error) {
        failure = jiraUnavailable(error);
      }
      throw failure;
    },
  };
}
