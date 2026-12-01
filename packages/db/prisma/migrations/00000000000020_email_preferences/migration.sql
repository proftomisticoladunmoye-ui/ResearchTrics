-- AlterTable
ALTER TABLE "researchers" ADD COLUMN "email_digest" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "researchers" ADD COLUMN "email_milestones" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "researchers" ADD COLUMN "email_onboarding" BOOLEAN NOT NULL DEFAULT true;
