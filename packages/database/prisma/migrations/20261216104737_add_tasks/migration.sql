-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "project_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(16) NOT NULL DEFAULT 'todo',
    "priority" VARCHAR(16) NOT NULL DEFAULT 'medium',
    "due_date" DATE,
    "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasks_owner_id_archived_at_updated_at_idx" ON "tasks"("owner_id", "archived_at", "updated_at");

-- CreateIndex
CREATE INDEX "tasks_owner_id_project_id_position_idx" ON "tasks"("owner_id", "project_id", "position");

-- CreateIndex
CREATE INDEX "tasks_project_id_idx" ON "tasks"("project_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints (architecture §8.1, §8.3). Prisma does not model
-- CHECK constraints; values come from TASK_STATUSES and TASK_PRIORITIES in
-- @devpilot/contracts.
ALTER TABLE "tasks"
    ADD CONSTRAINT "tasks_status_check" CHECK ("status" IN ('todo', 'in_progress', 'in_review', 'done', 'cancelled')),
    ADD CONSTRAINT "tasks_priority_check" CHECK ("priority" IN ('low', 'medium', 'high', 'urgent')),
    -- Prisma maps String[] to a nullable column; the API always stores an array.
    ADD CONSTRAINT "tasks_labels_check" CHECK ("labels" IS NOT NULL);
