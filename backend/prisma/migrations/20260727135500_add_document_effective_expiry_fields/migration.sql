ALTER TABLE "documents"
ADD COLUMN "effective_date" TIMESTAMP(3),
ADD COLUMN "expiry_date" TIMESTAMP(3),
ADD COLUMN "expiry_reminder_days" INTEGER;
