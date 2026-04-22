-- Ensure departments.type exists for hierarchy (department/block/board)
ALTER TABLE "departments"
  ADD COLUMN IF NOT EXISTS "type" VARCHAR(50) NOT NULL DEFAULT 'department';

