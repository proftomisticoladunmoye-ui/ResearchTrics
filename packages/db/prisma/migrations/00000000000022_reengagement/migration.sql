-- Re-engagement / "last seen" tracking for win-back emails.
ALTER TABLE "researchers" ADD COLUMN "last_seen_at" TIMESTAMP(3);
ALTER TABLE "researchers" ADD COLUMN "reengagement_email_at" TIMESTAMP(3);
CREATE INDEX "researchers_last_seen_at_idx" ON "researchers"("last_seen_at");
