-- CreateEnum
CREATE TYPE "SessionModality" AS ENUM ('ONLINE', 'IN_PERSON');

-- AlterEnum
ALTER TYPE "RoleType" ADD VALUE 'OWNER';

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "modality" "SessionModality" NOT NULL DEFAULT 'ONLINE';

-- AlterTable
ALTER TABLE "invoice_lines" ADD COLUMN     "is_taxable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "tax_jurisdiction" TEXT,
ADD COLUMN     "tax_rate_bps" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "student_subjects" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "preferred_modality" "SessionModality",
ADD COLUMN     "target_level" INTEGER;

-- AlterTable
ALTER TABLE "tutoring_sessions" ADD COLUMN     "modality" "SessionModality" NOT NULL DEFAULT 'ONLINE';

-- CreateTable
CREATE TABLE "student_tutor_preferences" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'ANY',
    "rank" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_tutor_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_capabilities" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "modality" "SessionModality" NOT NULL,
    "min_grade_level" INTEGER,
    "max_grade_level" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_capabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_tax_configs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "state_code" CHAR(2) NOT NULL DEFAULT 'CA',
    "region_name" TEXT,
    "tax_registration_id" TEXT,
    "default_sales_tax_bps" INTEGER NOT NULL DEFAULT 0,
    "tutoring_services_taxable" BOOLEAN NOT NULL DEFAULT false,
    "materials_taxable" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenant_tax_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_tutor_preferences_student_id_subject_rank_idx" ON "student_tutor_preferences"("student_id", "subject", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "student_tutor_preferences_student_id_tutor_id_subject_key" ON "student_tutor_preferences"("student_id", "tutor_id", "subject");

-- CreateIndex
CREATE INDEX "tutor_capabilities_tenant_id_subject_modality_is_active_idx" ON "tutor_capabilities"("tenant_id", "subject", "modality", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_capabilities_tutor_id_subject_modality_key" ON "tutor_capabilities"("tutor_id", "subject", "modality");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_tax_configs_tenant_id_key" ON "tenant_tax_configs"("tenant_id");

-- AddForeignKey
ALTER TABLE "student_tutor_preferences" ADD CONSTRAINT "student_tutor_preferences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_tutor_preferences" ADD CONSTRAINT "student_tutor_preferences_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_tutor_preferences" ADD CONSTRAINT "student_tutor_preferences_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_capabilities" ADD CONSTRAINT "tutor_capabilities_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_capabilities" ADD CONSTRAINT "tutor_capabilities_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_tax_configs" ADD CONSTRAINT "tenant_tax_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
