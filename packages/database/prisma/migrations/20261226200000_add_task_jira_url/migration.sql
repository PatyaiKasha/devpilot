-- The Jira issue an imported task came from (contract §7.2, ADR-007, D-023,
-- issue #205).

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "jira_url" TEXT;

-- Hand-written constraint: an issue page of a Jira Cloud site, as
-- jiraUrlSchema in @devpilot/contracts.
ALTER TABLE "tasks"
    ADD CONSTRAINT "tasks_jira_url_check"
        CHECK ("jira_url" ~ '^https://[a-z0-9][a-z0-9-]*\.atlassian\.net/browse/[A-Z][A-Z0-9_]*-[1-9][0-9]*$');
