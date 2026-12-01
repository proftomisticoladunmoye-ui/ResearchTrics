-- CreateEnum
CREATE TYPE "EmailEventType" AS ENUM ('delivered', 'opened', 'clicked', 'bounced', 'complained');

-- CreateTable
CREATE TABLE "email_events" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "type" "EmailEventType" NOT NULL,
    "message_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_suppressions" (
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_suppressions_pkey" PRIMARY KEY ("email")
);

-- CreateIndex
CREATE INDEX "email_events_type_created_at_idx" ON "email_events"("type", "created_at");

-- CreateIndex
CREATE INDEX "email_events_email_idx" ON "email_events"("email");
