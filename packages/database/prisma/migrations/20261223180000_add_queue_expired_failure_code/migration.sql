-- Failure code `queue_expired` (contract §7.8, issue #176): an execution that
-- waited in the queue for more than 24 hours is not started. The other values
-- are unchanged; test/agent-executions-table.test.js compares the list with
-- @devpilot/contracts.
ALTER TABLE "agent_executions"
    DROP CONSTRAINT "agent_executions_failure_code_check",
    ADD CONSTRAINT "agent_executions_failure_code_check"
        CHECK ("failure_code" IN ('queue_expired', 'cli_unavailable', 'not_signed_in', 'vendor_key_in_use',
            'plan_limit_reached', 'project_path_unavailable', 'working_tree_not_clean', 'timed_out',
            'worker_stopped', 'agent_failed'));
