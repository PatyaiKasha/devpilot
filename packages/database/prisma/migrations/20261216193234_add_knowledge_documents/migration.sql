-- CreateTable
CREATE TABLE "knowledge_documents" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "project_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "content" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "knowledge_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "knowledge_documents_owner_id_project_id_archived_at_updated_idx" ON "knowledge_documents"("owner_id", "project_id", "archived_at", "updated_at");

-- CreateIndex
CREATE INDEX "knowledge_documents_owner_id_archived_at_updated_at_idx" ON "knowledge_documents"("owner_id", "archived_at", "updated_at");

-- CreateIndex
CREATE INDEX "knowledge_documents_project_id_idx" ON "knowledge_documents"("project_id");

-- AddForeignKey
ALTER TABLE "knowledge_documents" ADD CONSTRAINT "knowledge_documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints (architecture §8.1, §8.3). Prisma does not model
-- CHECK constraints; category values come from KNOWLEDGE_CATEGORIES in
-- @devpilot/contracts. `scope` is not stored: it is derived from project_id.
ALTER TABLE "knowledge_documents"
    ADD CONSTRAINT "knowledge_documents_category_check" CHECK ("category" IN ('product_requirements', 'technical_specification', 'architecture', 'adr', 'api_documentation', 'coding_rules', 'ai_instructions', 'prompt', 'notes', 'other')),
    -- Prisma maps String[] to a nullable column; the API always stores an array.
    ADD CONSTRAINT "knowledge_documents_tags_check" CHECK ("tags" IS NOT NULL);
