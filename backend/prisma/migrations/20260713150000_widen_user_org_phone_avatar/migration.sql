-- SSO profile values can exceed the original user_org limits
ALTER TABLE "user_org" ALTER COLUMN "phone" TYPE VARCHAR(30);
ALTER TABLE "user_org" ALTER COLUMN "avatar_url" TYPE VARCHAR(2000);
