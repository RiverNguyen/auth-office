-- CreateTable
CREATE TABLE "signing_sessions" (
    "id" VARCHAR(50) NOT NULL DEFAULT gen_random_uuid()::text,
    "branch_id" INTEGER NOT NULL,
    "document_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "provider" VARCHAR(50) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "signing_url" VARCHAR(1000),
    "callback_url" VARCHAR(1000),
    "require_finalize_session" BOOLEAN NOT NULL DEFAULT false,
    "provider_tx_id" VARCHAR(200),
    "init_payload" JSONB,
    "callback_payload" JSONB,
    "consumed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signing_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "signing_sessions_branch_id_document_id_user_id_status_idx"
ON "signing_sessions"("branch_id", "document_id", "user_id", "status");

-- CreateIndex
CREATE INDEX "signing_sessions_provider_status_expires_at_idx"
ON "signing_sessions"("provider", "status", "expires_at");
