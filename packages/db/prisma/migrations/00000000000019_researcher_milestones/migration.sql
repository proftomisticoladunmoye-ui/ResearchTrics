-- CreateTable
CREATE TABLE "researcher_milestones" (
    "id" TEXT NOT NULL,
    "researcher_id" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "researcher_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "researcher_milestones_researcher_id_metric_threshold_key" ON "researcher_milestones"("researcher_id", "metric", "threshold");

-- CreateIndex
CREATE INDEX "researcher_milestones_researcher_id_idx" ON "researcher_milestones"("researcher_id");
