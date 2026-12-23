-- The commit of a run's changes, made only when the owner asks for it
-- (contract §7.8, ADR-005 addition, D-018, issue #187).

-- AlterTable
ALTER TABLE "agent_executions" ADD COLUMN     "changes_tree" VARCHAR(64),
ADD COLUMN     "commit_failure_code" VARCHAR(32),
ADD COLUMN     "commit_failure_message" VARCHAR(500),
ADD COLUMN     "commit_finished_at" TIMESTAMPTZ(3),
ADD COLUMN     "commit_hash" VARCHAR(64),
ADD COLUMN     "commit_message" TEXT,
ADD COLUMN     "commit_requested_at" TIMESTAMPTZ(3),
ADD COLUMN     "commit_state" VARCHAR(16);

-- CreateIndex
CREATE INDEX "agent_executions_commit_requested_idx" ON "agent_executions"("owner_id", "commit_requested_at") WHERE ("commit_requested_at" IS NOT NULL AND "commit_finished_at" IS NULL);

-- Hand-written constraints. Enum values come from @devpilot/contracts;
-- test/agent-executions-table.test.js compares them. `commit_state` is null
-- until the first request (`available` or `unavailable` in the API). While
-- the request is open, `commit_hash` names the commit that is about to be made.
ALTER TABLE "agent_executions"
    ADD CONSTRAINT "agent_executions_changes_tree_check"
        CHECK ("changes_tree" IS NULL OR ("base_commit" IS NOT NULL AND "finished_at" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_commit_state_check"
        CHECK ("commit_state" IN ('requested', 'committed', 'failed')),
    ADD CONSTRAINT "agent_executions_commit_failure_code_check"
        CHECK ("commit_failure_code" IN ('request_expired', 'project_path_unavailable', 'filter_not_allowed',
            'head_moved', 'changes_differ', 'author_unknown', 'commit_failed')),
    ADD CONSTRAINT "agent_executions_commit_request_check"
        CHECK (("commit_state" IS NOT NULL) = ("commit_message" IS NOT NULL)
            AND ("commit_state" IS NOT NULL) = ("commit_requested_at" IS NOT NULL)
            AND ("commit_state" IS NULL OR "changes_tree" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_commit_failure_check"
        CHECK (("commit_state" IS NOT DISTINCT FROM 'failed') = ("commit_failure_code" IS NOT NULL)
            AND ("commit_state" IS NOT DISTINCT FROM 'failed') = ("commit_failure_message" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_commit_finished_at_check"
        CHECK (COALESCE("commit_state" IN ('committed', 'failed'), false) = ("commit_finished_at" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_commit_hash_check"
        CHECK (("commit_state" IS DISTINCT FROM 'committed' OR "commit_hash" IS NOT NULL)
            AND ("commit_hash" IS NULL OR COALESCE("commit_state" IN ('requested', 'committed'), false)));
