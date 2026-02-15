-- CreateEnum
CREATE TYPE "AvailabilityExceptionKind" AS ENUM ('BLOCK', 'EXTRA');

-- CreateEnum
CREATE TYPE "SessionRequestStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'CANCELED');

-- CreateEnum
CREATE TYPE "SessionRequestSource" AS ENUM ('PARENT', 'ADMIN', 'OWNER');

-- AlterTable
ALTER TABLE "tutoring_sessions" ADD COLUMN     "session_request_id" UUID;

-- CreateTable
CREATE TABLE "tutor_weekly_availabilities" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "modality" "SessionModality" NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'ANY',
    "min_grade_level" INTEGER,
    "max_grade_level" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tutor_weekly_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_availability_exceptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "exception_date" DATE NOT NULL,
    "kind" "AvailabilityExceptionKind" NOT NULL,
    "start_minute" INTEGER,
    "end_minute" INTEGER,
    "modality" "SessionModality",
    "subject" TEXT,
    "min_grade_level" INTEGER,
    "max_grade_level" INTEGER,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tutor_availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "requested_by_user_id" UUID,
    "requested_for_tutor_id" UUID,
    "assigned_tutor_id" UUID,
    "subject" TEXT NOT NULL,
    "target_level" INTEGER,
    "modality" "SessionModality" NOT NULL,
    "preferred_start_at" TIMESTAMPTZ(6),
    "window_start_at" TIMESTAMPTZ(6),
    "window_end_at" TIMESTAMPTZ(6),
    "duration_hours" INTEGER NOT NULL DEFAULT 1,
    "source" "SessionRequestSource" NOT NULL DEFAULT 'PARENT',
    "status" "SessionRequestStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "notes" TEXT,
    "decision_notes" TEXT,
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "session_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tutor_weekly_availabilities_tenant_id_tutor_id_weekday_is_a_idx" ON "tutor_weekly_availabilities"("tenant_id", "tutor_id", "weekday", "is_active");

-- CreateIndex
CREATE INDEX "tutor_weekly_availabilities_tenant_id_subject_modality_is_a_idx" ON "tutor_weekly_availabilities"("tenant_id", "subject", "modality", "is_active");

-- CreateIndex
CREATE INDEX "tutor_availability_exceptions_tenant_id_tutor_id_exception__idx" ON "tutor_availability_exceptions"("tenant_id", "tutor_id", "exception_date", "is_active");

-- CreateIndex
CREATE INDEX "session_requests_tenant_id_status_created_at_idx" ON "session_requests"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "session_requests_tenant_id_student_id_status_idx" ON "session_requests"("tenant_id", "student_id", "status");

-- CreateIndex
CREATE INDEX "session_requests_tenant_id_assigned_tutor_id_status_idx" ON "session_requests"("tenant_id", "assigned_tutor_id", "status");

-- AddForeignKey
ALTER TABLE "tutor_weekly_availabilities" ADD CONSTRAINT "tutor_weekly_availabilities_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_weekly_availabilities" ADD CONSTRAINT "tutor_weekly_availabilities_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_availability_exceptions" ADD CONSTRAINT "tutor_availability_exceptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_availability_exceptions" ADD CONSTRAINT "tutor_availability_exceptions_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_requested_for_tutor_id_fkey" FOREIGN KEY ("requested_for_tutor_id") REFERENCES "tutors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_assigned_tutor_id_fkey" FOREIGN KEY ("assigned_tutor_id") REFERENCES "tutors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_requests" ADD CONSTRAINT "session_requests_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutoring_sessions" ADD CONSTRAINT "tutoring_sessions_session_request_id_fkey" FOREIGN KEY ("session_request_id") REFERENCES "session_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Domain constraints for scheduling integrity
ALTER TABLE "tutor_weekly_availabilities"
  ADD CONSTRAINT "twa_weekday_chk" CHECK ("weekday" BETWEEN 0 AND 6),
  ADD CONSTRAINT "twa_start_minute_chk" CHECK ("start_minute" BETWEEN 0 AND 1439),
  ADD CONSTRAINT "twa_end_minute_chk" CHECK ("end_minute" BETWEEN 1 AND 1440),
  ADD CONSTRAINT "twa_window_range_chk" CHECK ("end_minute" > "start_minute"),
  ADD CONSTRAINT "twa_grade_range_chk"
  CHECK ("max_grade_level" IS NULL OR "min_grade_level" IS NULL OR "max_grade_level" >= "min_grade_level");

ALTER TABLE "tutor_availability_exceptions"
  ADD CONSTRAINT "tae_minute_range_chk"
  CHECK (
    ("start_minute" IS NULL OR "start_minute" BETWEEN 0 AND 1439)
    AND ("end_minute" IS NULL OR "end_minute" BETWEEN 1 AND 1440)
  ),
  ADD CONSTRAINT "tae_window_range_chk"
  CHECK ("start_minute" IS NULL OR "end_minute" IS NULL OR "end_minute" > "start_minute"),
  ADD CONSTRAINT "tae_grade_range_chk"
  CHECK ("max_grade_level" IS NULL OR "min_grade_level" IS NULL OR "max_grade_level" >= "min_grade_level");

ALTER TABLE "session_requests"
  ADD CONSTRAINT "sr_duration_hours_chk" CHECK ("duration_hours" BETWEEN 1 AND 4),
  ADD CONSTRAINT "sr_window_range_chk"
  CHECK ("window_start_at" IS NULL OR "window_end_at" IS NULL OR "window_end_at" >= "window_start_at");
