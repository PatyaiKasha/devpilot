-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "local_path" TEXT;

-- CreateTable
CREATE TABLE "agent_executions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "agent_profile_id" UUID NOT NULL,
    "agent_profile_name" VARCHAR(100) NOT NULL,
    "project_id" UUID NOT NULL,
    "project_name" VARCHAR(100) NOT NULL,
    "task_id" UUID,
    "adapter" VARCHAR(32) NOT NULL DEFAULT 'claude_code',
    "model" TEXT,
    "status" VARCHAR(16) NOT NULL DEFAULT 'queued',
    "prompt" TEXT NOT NULL,
    "timeout_seconds" INTEGER NOT NULL DEFAULT 900,
    "input_snapshot" JSONB NOT NULL,
    "base_commit" VARCHAR(64),
    "result" TEXT,
    "changed_files" JSONB NOT NULL DEFAULT '[]',
    "diff" TEXT NOT NULL DEFAULT '',
    "diff_truncated" BOOLEAN NOT NULL DEFAULT false,
    "failure_code" VARCHAR(32),
    "failure_message" VARCHAR(500),
    "retry_at" TIMESTAMPTZ(3),
    "cancel_requested_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "execution_events" (
    "execution_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "event_type" VARCHAR(32) NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "execution_events_pkey" PRIMARY KEY ("execution_id","sequence")
);

-- CreateIndex
CREATE INDEX "agent_executions_owner_id_created_at_idx" ON "agent_executions"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_executions_status_created_at_idx" ON "agent_executions"("status", "created_at");

-- CreateIndex
CREATE INDEX "agent_executions_agent_profile_id_idx" ON "agent_executions"("agent_profile_id");

-- CreateIndex
CREATE INDEX "agent_executions_project_id_idx" ON "agent_executions"("project_id");

-- CreateIndex
CREATE INDEX "agent_executions_task_id_idx" ON "agent_executions"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_executions_one_active_per_owner_key" ON "agent_executions"("owner_id") WHERE ("started_at" IS NOT NULL AND "finished_at" IS NULL);

-- AddForeignKey
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_agent_profile_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_events" ADD CONSTRAINT "execution_events_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "agent_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written constraints (architecture §8.1, contract §21). Enum values
-- come from @devpilot/contracts; test/agent-executions-table.test.js compares
-- them.
ALTER TABLE "agent_executions"
    ADD CONSTRAINT "agent_executions_status_check"
        CHECK ("status" IN ('queued', 'starting', 'running', 'completed', 'failed', 'cancelled')),
    ADD CONSTRAINT "agent_executions_adapter_check"
        CHECK ("adapter" IN ('claude_code')),
    ADD CONSTRAINT "agent_executions_failure_code_check"
        CHECK ("failure_code" IN ('cli_unavailable', 'not_signed_in', 'vendor_key_in_use', 'plan_limit_reached',
            'project_path_unavailable', 'working_tree_not_clean', 'timed_out', 'worker_stopped', 'agent_failed')),
    ADD CONSTRAINT "agent_executions_failure_check"
        CHECK (("status" = 'failed') = ("failure_code" IS NOT NULL)
            AND ("status" = 'failed') = ("failure_message" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_retry_at_check"
        CHECK ("retry_at" IS NULL OR "failure_code" IS NOT DISTINCT FROM 'plan_limit_reached'),
    ADD CONSTRAINT "agent_executions_started_at_check"
        CHECK (("status" <> 'queued' OR "started_at" IS NULL)
            AND ("status" NOT IN ('starting', 'running', 'completed') OR "started_at" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_finished_at_check"
        CHECK (("status" IN ('completed', 'failed', 'cancelled')) = ("finished_at" IS NOT NULL)),
    ADD CONSTRAINT "agent_executions_cancel_requested_at_check"
        CHECK ("status" <> 'cancelled' OR "cancel_requested_at" IS NOT NULL),
    ADD CONSTRAINT "agent_executions_timeout_seconds_check"
        CHECK ("timeout_seconds" BETWEEN 60 AND 3600),
    ADD CONSTRAINT "agent_executions_json_check"
        CHECK (jsonb_typeof("input_snapshot") = 'object' AND jsonb_typeof("changed_files") = 'array');

ALTER TABLE "execution_events"
    ADD CONSTRAINT "execution_events_event_type_check"
        CHECK ("event_type" IN ('status_changed', 'message', 'tool_used', 'action_denied')),
    ADD CONSTRAINT "execution_events_sequence_check" CHECK ("sequence" >= 1),
    ADD CONSTRAINT "execution_events_payload_check" CHECK (jsonb_typeof("payload") = 'object');
