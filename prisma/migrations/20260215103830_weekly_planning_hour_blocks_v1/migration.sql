-- CreateEnum
CREATE TYPE "HourBlockStatus" AS ENUM ('ACTIVE', 'EXHAUSTED', 'EXPIRED', 'CANCELED');

-- CreateEnum
CREATE TYPE "HourBlockUsageKind" AS ENUM ('PURCHASE', 'TAUGHT_HOUR', 'MISSED_EXCUSED', 'MISSED_UNEXCUSED', 'MANUAL_CREDIT', 'MANUAL_DEBIT');

-- CreateEnum
CREATE TYPE "WeeklyPlanningRequestStatus" AS ENUM ('SUBMITTED', 'IN_REVIEW', 'SCHEDULED', 'PARTIALLY_SCHEDULED', 'CANCELED');

-- CreateEnum
CREATE TYPE "WeeklyPlanningRequestSource" AS ENUM ('PARENT', 'ADMIN', 'OWNER');

-- CreateEnum
CREATE TYPE "WeeklyPlanningSlotFlexibility" AS ENUM ('EXACT_HOUR', 'PREFERRED_HOUR', 'FLEXIBLE_DAY');

-- AlterTable
ALTER TABLE "session_requests" ADD COLUMN     "weekly_planning_slot_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "timezone" TEXT;

-- CreateTable
CREATE TABLE "hour_blocks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "agreement_id" UUID,
    "created_by_user_id" UUID,
    "label" TEXT DEFAULT 'Prepaid hours',
    "purchased_hours" INTEGER NOT NULL,
    "consumed_hours" INTEGER NOT NULL DEFAULT 0,
    "hourly_rate_cents" INTEGER NOT NULL,
    "missed_excused_fee_cents" INTEGER NOT NULL DEFAULT 0,
    "missed_unexcused_fee_cents" INTEGER NOT NULL DEFAULT 0,
    "purchased_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" DATE,
    "status" "HourBlockStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "hour_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hour_block_usages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "hour_block_id" UUID NOT NULL,
    "student_id" UUID,
    "session_id" UUID,
    "kind" "HourBlockUsageKind" NOT NULL,
    "hours_delta" INTEGER NOT NULL,
    "rate_cents" INTEGER,
    "fee_cents" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hour_block_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_planning_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "requested_by_user_id" UUID,
    "preferred_tutor_id" UUID,
    "week_start_date" DATE NOT NULL,
    "submit_by_at" TIMESTAMPTZ(6),
    "status" "WeeklyPlanningRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
    "source" "WeeklyPlanningRequestSource" NOT NULL DEFAULT 'PARENT',
    "total_requested_hours" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "weekly_planning_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_planning_request_slots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "weekly_planning_request_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_minute" INTEGER,
    "duration_hours" INTEGER NOT NULL DEFAULT 1,
    "subject" TEXT NOT NULL,
    "target_level" INTEGER,
    "modality" "SessionModality" NOT NULL,
    "flexibility" "WeeklyPlanningSlotFlexibility" NOT NULL DEFAULT 'PREFERRED_HOUR',
    "requested_tutor_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_planning_request_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "hour_blocks_tenant_id_account_id_status_idx" ON "hour_blocks"("tenant_id", "account_id", "status");

-- CreateIndex
CREATE INDEX "hour_blocks_tenant_id_purchased_at_idx" ON "hour_blocks"("tenant_id", "purchased_at" DESC);

-- CreateIndex
CREATE INDEX "hour_block_usages_tenant_id_account_id_created_at_idx" ON "hour_block_usages"("tenant_id", "account_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "hour_block_usages_hour_block_id_created_at_idx" ON "hour_block_usages"("hour_block_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "hour_block_usages_session_id_idx" ON "hour_block_usages"("session_id");

-- CreateIndex
CREATE INDEX "weekly_planning_requests_tenant_id_status_week_start_date_idx" ON "weekly_planning_requests"("tenant_id", "status", "week_start_date");

-- CreateIndex
CREATE INDEX "weekly_planning_requests_tenant_id_student_id_week_start_da_idx" ON "weekly_planning_requests"("tenant_id", "student_id", "week_start_date");

-- CreateIndex
CREATE INDEX "weekly_planning_request_slots_tenant_id_weekly_planning_req_idx" ON "weekly_planning_request_slots"("tenant_id", "weekly_planning_request_id", "weekday");

-- CreateIndex
CREATE INDEX "weekly_planning_request_slots_tenant_id_requested_tutor_id_idx" ON "weekly_planning_request_slots"("tenant_id", "requested_tutor_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_requests_weekly_planning_slot_id_key" ON "session_requests"("weekly_planning_slot_id");

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_weekly_planning_slot_id_fkey" FOREIGN KEY ("weekly_planning_slot_id") REFERENCES "weekly_planning_request_slots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_blocks" ADD CONSTRAINT "hour_blocks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_blocks" ADD CONSTRAINT "hour_blocks_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_blocks" ADD CONSTRAINT "hour_blocks_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "service_agreements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_blocks" ADD CONSTRAINT "hour_blocks_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_hour_block_id_fkey" FOREIGN KEY ("hour_block_id") REFERENCES "hour_blocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "tutoring_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_block_usages" ADD CONSTRAINT "hour_block_usages_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_requests" ADD CONSTRAINT "weekly_planning_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_requests" ADD CONSTRAINT "weekly_planning_requests_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_requests" ADD CONSTRAINT "weekly_planning_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_requests" ADD CONSTRAINT "weekly_planning_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_requests" ADD CONSTRAINT "weekly_planning_requests_preferred_tutor_id_fkey" FOREIGN KEY ("preferred_tutor_id") REFERENCES "tutors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_request_slots" ADD CONSTRAINT "weekly_planning_request_slots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_request_slots" ADD CONSTRAINT "weekly_planning_request_slots_weekly_planning_request_id_fkey" FOREIGN KEY ("weekly_planning_request_id") REFERENCES "weekly_planning_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_planning_request_slots" ADD CONSTRAINT "weekly_planning_request_slots_requested_tutor_id_fkey" FOREIGN KEY ("requested_tutor_id") REFERENCES "tutors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

