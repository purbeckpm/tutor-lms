-- CreateEnum
CREATE TYPE "TutorWeekPlanStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateTable
CREATE TABLE "tutor_week_plans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "week_start_date" DATE NOT NULL,
    "status" "TutorWeekPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "submitted_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tutor_week_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tutor_week_plans_tutor_id_week_start_date_key" ON "tutor_week_plans"("tutor_id", "week_start_date");

-- CreateIndex
CREATE INDEX "tutor_week_plans_tenant_id_week_start_date_status_idx" ON "tutor_week_plans"("tenant_id", "week_start_date", "status");

-- AddForeignKey
ALTER TABLE "tutor_week_plans" ADD CONSTRAINT "tutor_week_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_week_plans" ADD CONSTRAINT "tutor_week_plans_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
