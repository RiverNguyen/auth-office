-- Add client source marker to separate web vs mobile coordinate systems.
ALTER TABLE "doc_signatures"
ADD COLUMN "client_source" VARCHAR(20) NOT NULL DEFAULT 'web';

