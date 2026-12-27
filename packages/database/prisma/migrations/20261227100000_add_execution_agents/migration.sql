-- CreateTable
CREATE TABLE "agent_execution_agents" (
    "execution_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "agent_profile_id" UUID NOT NULL,
    "agent_profile_name" VARCHAR(100) NOT NULL,
    "can_edit" BOOLEAN NOT NULL,

    CONSTRAINT "agent_execution_agents_pkey" PRIMARY KEY ("execution_id","position")
);

-- CreateIndex
CREATE INDEX "agent_execution_agents_agent_profile_id_idx" ON "agent_execution_agents"("agent_profile_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_execution_agents_execution_id_agent_profile_id_key" ON "agent_execution_agents"("execution_id", "agent_profile_id");

-- AddForeignKey
ALTER TABLE "agent_execution_agents" ADD CONSTRAINT "agent_execution_agents_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "agent_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_execution_agents" ADD CONSTRAINT "agent_execution_agents_agent_profile_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints (architecture §8.1, contract §7.8, ADR-008). The
-- values come from @devpilot/contracts; test/agent-executions-table.test.js
-- compares them.
ALTER TABLE "agent_execution_agents"
    ADD CONSTRAINT "agent_execution_agents_position_check" CHECK ("position" BETWEEN 0 AND 5);

ALTER TABLE "agent_executions"
    DROP CONSTRAINT "agent_executions_failure_code_check",
    ADD CONSTRAINT "agent_executions_failure_code_check"
        CHECK ("failure_code" IN ('queue_expired', 'cli_unavailable', 'not_signed_in', 'vendor_key_in_use',
            'plan_limit_reached', 'project_path_unavailable', 'working_tree_not_clean', 'timed_out', 'worker_stopped',
            'agent_limit_reached', 'agent_failed'));

ALTER TABLE "execution_events"
    DROP CONSTRAINT "execution_events_event_type_check",
    ADD CONSTRAINT "execution_events_event_type_check"
        CHECK ("event_type" IN ('status_changed', 'message', 'tool_used', 'action_denied', 'agent_started', 'agent_finished'));
