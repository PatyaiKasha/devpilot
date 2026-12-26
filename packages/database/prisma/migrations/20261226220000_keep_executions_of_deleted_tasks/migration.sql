-- A task can be deleted; its executions stay without it (contract §8.2,
-- D-025, issue #216). The API refuses it while one of them is unfinished.

-- DropForeignKey
ALTER TABLE "agent_executions" DROP CONSTRAINT "agent_executions_task_id_fkey";

-- AddForeignKey
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
