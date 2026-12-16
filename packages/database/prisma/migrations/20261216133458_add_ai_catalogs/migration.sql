-- CreateTable
CREATE TABLE "ai_tools" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "website_url" TEXT,
    "category" VARCHAR(32) NOT NULL,
    "notes" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_tools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_providers" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "website_url" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_models" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "model_key" VARCHAR(120),
    "description" TEXT,
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "context_window" INTEGER,
    "input_price_per_million" DECIMAL(14,6),
    "output_price_per_million" DECIMAL(14,6),
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "is_preferred" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_tools_owner_id_updated_at_idx" ON "ai_tools"("owner_id", "updated_at");

-- CreateIndex
CREATE INDEX "ai_providers_owner_id_updated_at_idx" ON "ai_providers"("owner_id", "updated_at");

-- CreateIndex
CREATE INDEX "ai_models_owner_id_provider_id_idx" ON "ai_models"("owner_id", "provider_id");

-- CreateIndex
CREATE INDEX "ai_models_owner_id_updated_at_idx" ON "ai_models"("owner_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_models_one_preferred_per_owner_key" ON "ai_models"("owner_id") WHERE ("is_preferred" = true);

-- AddForeignKey
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "ai_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints (architecture §8.1, §8.3). Prisma does not model
-- CHECK constraints; category values come from AI_TOOL_CATEGORIES in
-- @devpilot/contracts.
ALTER TABLE "ai_tools"
    ADD CONSTRAINT "ai_tools_category_check" CHECK ("category" IN ('ide', 'coding_assistant', 'agent_platform', 'terminal', 'research', 'design', 'other'));

ALTER TABLE "ai_models"
    -- A null price is unknown, never zero; a known price is not negative.
    ADD CONSTRAINT "ai_models_input_price_check" CHECK ("input_price_per_million" >= 0),
    ADD CONSTRAINT "ai_models_output_price_check" CHECK ("output_price_per_million" >= 0),
    ADD CONSTRAINT "ai_models_context_window_check" CHECK ("context_window" > 0),
    -- G-15: three uppercase letters, not checked against the ISO 4217 list.
    ADD CONSTRAINT "ai_models_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    -- Prisma maps String[] to a nullable column; the API always stores an array.
    ADD CONSTRAINT "ai_models_capabilities_check" CHECK ("capabilities" IS NOT NULL);
