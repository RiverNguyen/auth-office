-- Quyền riêng từng người, chồng lên quyền của vai trò (grant = cho thêm, deny = chặn)
CREATE TABLE "user_permissions" (
    "id" SERIAL NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "permission_id" INTEGER NOT NULL,
    "effect" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_permissions_effect_check" CHECK ("effect" IN ('grant', 'deny'))
);

CREATE UNIQUE INDEX "user_permissions_username_permission_id_key" ON "user_permissions"("username", "permission_id");
CREATE INDEX "user_permissions_username_idx" ON "user_permissions"("username");

ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
