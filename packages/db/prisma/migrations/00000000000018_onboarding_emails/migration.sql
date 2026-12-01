-- CreateTable
CREATE TABLE "onboarding_emails" (
    "id" TEXT NOT NULL,
    "researcher_id" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_emails_researcher_id_step_key" ON "onboarding_emails"("researcher_id", "step");
