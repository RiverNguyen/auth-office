-- CreateTable
CREATE TABLE "ai_chat_histories" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER,
    "user_id" INTEGER NOT NULL,
    "sessions_payload" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_chat_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_chat_histories_user_id_key" ON "ai_chat_histories"("user_id");

-- CreateIndex
CREATE INDEX "ai_chat_histories_branch_id_idx" ON "ai_chat_histories"("branch_id");

-- AddForeignKey
ALTER TABLE "ai_chat_histories" ADD CONSTRAINT "ai_chat_histories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_chat_histories" ADD CONSTRAINT "ai_chat_histories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
