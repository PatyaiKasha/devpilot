-- A commit message suggested from the changes of a run (contract §7.8,
-- ADR-005 addition, D-022, issue #210).

-- AlterTable
ALTER TABLE "agent_executions" ADD COLUMN     "commit_suggestion" TEXT,
ADD COLUMN     "suggestion_pending" BOOLEAN NOT NULL DEFAULT false;

-- Hand-written constraint: only changes that can be committed get a
-- suggestion, and a pending one has no text yet.
ALTER TABLE "agent_executions"
    ADD CONSTRAINT "agent_executions_commit_suggestion_check"
        CHECK (("commit_suggestion" IS NULL AND NOT "suggestion_pending")
            OR ("changes_tree" IS NOT NULL AND ("commit_suggestion" IS NULL) = "suggestion_pending"));
