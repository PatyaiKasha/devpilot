-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(16) NOT NULL DEFAULT 'active',
    "tech_stack" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "repository_url" TEXT,
    "instructions" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_owner_id_status_updated_at_idx" ON "projects"("owner_id", "status", "updated_at");

-- Hand-written constraints (architecture §8.1, §8.3). Prisma does not model
-- CHECK constraints; values come from PROJECT_STATUSES in @devpilot/contracts.
ALTER TABLE "projects"
    ADD CONSTRAINT "projects_status_check" CHECK ("status" IN ('active', 'archived')),
    ADD CONSTRAINT "projects_archived_at_check" CHECK (("status" = 'archived') = ("archived_at" IS NOT NULL)),
    -- Prisma maps String[] to a nullable column; the API always stores an array.
    ADD CONSTRAINT "projects_tech_stack_check" CHECK ("tech_stack" IS NOT NULL);
