-- CreateTable
CREATE TABLE "agent_profiles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "role" VARCHAR(80) NOT NULL,
    "instructions" TEXT NOT NULL,
    "preferred_tool_id" UUID,
    "preferred_model_id" UUID,
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_profile_projects" (
    "agent_profile_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,

    CONSTRAINT "agent_profile_projects_pkey" PRIMARY KEY ("agent_profile_id","project_id")
);

-- CreateTable
CREATE TABLE "agent_profile_knowledge_documents" (
    "agent_profile_id" UUID NOT NULL,
    "knowledge_document_id" UUID NOT NULL,

    CONSTRAINT "agent_profile_knowledge_documents_pkey" PRIMARY KEY ("agent_profile_id","knowledge_document_id")
);

-- CreateIndex
CREATE INDEX "agent_profiles_owner_id_updated_at_idx" ON "agent_profiles"("owner_id", "updated_at");

-- CreateIndex
CREATE INDEX "agent_profiles_preferred_tool_id_idx" ON "agent_profiles"("preferred_tool_id");

-- CreateIndex
CREATE INDEX "agent_profiles_preferred_model_id_idx" ON "agent_profiles"("preferred_model_id");

-- CreateIndex
CREATE INDEX "agent_profile_projects_project_id_idx" ON "agent_profile_projects"("project_id");

-- CreateIndex
CREATE INDEX "agent_profile_knowledge_documents_knowledge_document_id_idx" ON "agent_profile_knowledge_documents"("knowledge_document_id");

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_preferred_tool_id_fkey" FOREIGN KEY ("preferred_tool_id") REFERENCES "ai_tools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_preferred_model_id_fkey" FOREIGN KEY ("preferred_model_id") REFERENCES "ai_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profile_projects" ADD CONSTRAINT "agent_profile_projects_agent_profile_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profile_projects" ADD CONSTRAINT "agent_profile_projects_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profile_knowledge_documents" ADD CONSTRAINT "agent_profile_knowledge_documents_agent_profile_id_fkey" FOREIGN KEY ("agent_profile_id") REFERENCES "agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profile_knowledge_documents" ADD CONSTRAINT "agent_profile_knowledge_documents_knowledge_document_id_fkey" FOREIGN KEY ("knowledge_document_id") REFERENCES "knowledge_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraint (architecture §8.1). Prisma maps String[] to a
-- nullable column; the API always stores an array.
ALTER TABLE "agent_profiles"
    ADD CONSTRAINT "agent_profiles_capabilities_check" CHECK ("capabilities" IS NOT NULL);
