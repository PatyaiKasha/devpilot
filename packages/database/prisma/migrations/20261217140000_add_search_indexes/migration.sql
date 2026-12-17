-- Text-search indexes for the six searchable types (issue #50, architecture §8.3).
-- The expressions are SEARCH_INDEXES in src/search.js: the search query must repeat
-- them exactly for PostgreSQL to use these indexes. Prisma does not manage expression
-- indexes, so they cause no drift in migrate dev.

-- projects
CREATE INDEX "projects_search_idx" ON "projects" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(name, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(description, '')), 'B'))) WHERE archived_at IS NULL;

-- tasks
CREATE INDEX "tasks_search_idx" ON "tasks" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(title, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(description, '')), 'B'))) WHERE archived_at IS NULL;

-- knowledge
CREATE INDEX "knowledge_documents_search_idx" ON "knowledge_documents" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(title, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(content, '')), 'C'))) WHERE archived_at IS NULL;

-- ai-tools
CREATE INDEX "ai_tools_search_idx" ON "ai_tools" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(name, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(description, '')), 'B')));

-- ai-models
CREATE INDEX "ai_models_search_idx" ON "ai_models" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(name, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(model_key, '')), 'B')));

-- agent-profiles
CREATE INDEX "agent_profiles_search_idx" ON "agent_profiles" USING GIN ((setweight(to_tsvector('simple'::regconfig, COALESCE(name, '')), 'A') || setweight(to_tsvector('simple'::regconfig, COALESCE(role, '')), 'B') || setweight(to_tsvector('simple'::regconfig, COALESCE(description, '')), 'B')));
