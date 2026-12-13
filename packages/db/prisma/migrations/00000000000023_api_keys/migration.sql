-- API keys for programmatic access + per-key monthly usage meter.

CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "researcher_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");
CREATE INDEX "api_keys_researcher_id_idx" ON "api_keys"("researcher_id");

CREATE TABLE "api_key_usage" (
    "id" TEXT NOT NULL,
    "api_key_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "api_key_usage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "api_key_usage_api_key_id_period_key" ON "api_key_usage"("api_key_id", "period");
