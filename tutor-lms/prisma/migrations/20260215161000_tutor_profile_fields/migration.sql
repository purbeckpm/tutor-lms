-- AlterTable
ALTER TABLE "tutors"
ADD COLUMN "education" TEXT,
ADD COLUMN "photo_url" TEXT,
ADD COLUMN "offers_online" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "offers_in_person" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "area_served" TEXT;
