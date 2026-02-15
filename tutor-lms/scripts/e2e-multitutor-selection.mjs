import { PrismaClient, SessionModality, TutorWeekPlanStatus } from "@prisma/client";

const prisma = new PrismaClient();
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

function nextMondayUtc() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
  const day = d.getUTCDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + daysUntilMonday);
  return d;
}

async function postJson(path, payload, role = "PARENT") {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `demo_role=${role}`,
    },
    body: JSON.stringify(payload),
  });

  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  const rollback = [];

  try {
    const admin = await prisma.user.findFirst({
      where: { email: "admin@demo.local" },
      select: { id: true, tenantId: true },
    });
    if (!admin) throw new Error("Missing seeded admin user");

    const student = await prisma.student.findFirst({
      where: { tenantId: admin.tenantId },
      select: { id: true },
    });
    if (!student) throw new Error("Missing seeded student");

    const primaryTutor = await prisma.tutor.findFirst({
      where: { tenantId: admin.tenantId, isActive: true },
      select: { id: true },
    });

    if (!primaryTutor) throw new Error("Need at least one active tutor for multi-tutor E2E");

    const tempKey = Date.now();
    const tempUser = await prisma.user.create({
      data: {
        tenantId: admin.tenantId,
        email: `qa-multitutor-${tempKey}@demo.local`,
        passwordHash: "qa-temp",
        firstName: "QA",
        lastName: "Secondary Tutor",
        status: "ACTIVE",
      },
      select: { id: true },
    });

    const tempTutor = await prisma.tutor.create({
      data: {
        tenantId: admin.tenantId,
        userId: tempUser.id,
        hourlyPayRateCents: 3000,
        isActive: true,
      },
      select: { id: true },
    });

    rollback.push(async () => {
      await prisma.tutor.delete({ where: { id: tempTutor.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: tempUser.id } }).catch(() => {});
    });

    const primaryTutorId = primaryTutor.id;
    const secondaryTutorId = tempTutor.id;
    const weekStartDate = nextMondayUtc();

    const existingCapability = await prisma.tutorCapability.findUnique({
      where: {
        tutorId_subject_modality: {
          tutorId: secondaryTutorId,
          subject: "Math",
          modality: SessionModality.ONLINE,
        },
      },
      select: { id: true, isActive: true, minGradeLevel: true, maxGradeLevel: true },
    });

    if (!existingCapability) {
      const createdCapability = await prisma.tutorCapability.create({
        data: {
          tenantId: admin.tenantId,
          tutorId: secondaryTutorId,
          subject: "Math",
          modality: SessionModality.ONLINE,
          minGradeLevel: 6,
          maxGradeLevel: 12,
          isActive: true,
        },
        select: { id: true },
      });

      rollback.push(async () => {
        await prisma.tutorCapability.delete({ where: { id: createdCapability.id } }).catch(() => {});
      });
    } else if (!existingCapability.isActive) {
      await prisma.tutorCapability.update({
        where: { id: existingCapability.id },
        data: { isActive: true },
      });

      rollback.push(async () => {
        await prisma.tutorCapability.update({
          where: { id: existingCapability.id },
          data: { isActive: false },
        }).catch(() => {});
      });
    }

    const createdAvailability = await prisma.tutorWeeklyAvailability.create({
      data: {
        tenantId: admin.tenantId,
        tutorId: secondaryTutorId,
        weekday: 1,
        startMinute: 540,
        endMinute: 720,
        modality: SessionModality.ONLINE,
        subject: "Math",
        isActive: true,
      },
      select: { id: true },
    });

    rollback.push(async () => {
      await prisma.tutorWeeklyAvailability.delete({ where: { id: createdAvailability.id } }).catch(() => {});
    });

    const existingPreference = await prisma.studentTutorPreference.findUnique({
      where: {
        studentId_tutorId_subject: {
          studentId: student.id,
          tutorId: secondaryTutorId,
          subject: "Math",
        },
      },
      select: { id: true },
    });

    if (!existingPreference) {
      const createdPreference = await prisma.studentTutorPreference.create({
        data: {
          tenantId: admin.tenantId,
          studentId: student.id,
          tutorId: secondaryTutorId,
          subject: "Math",
          rank: 2,
        },
        select: { id: true },
      });

      rollback.push(async () => {
        await prisma.studentTutorPreference.delete({ where: { id: createdPreference.id } }).catch(() => {});
      });
    }

    for (const tutorId of [primaryTutorId, secondaryTutorId]) {
      const existingPlan = await prisma.tutorWeekPlan.findUnique({
        where: { tutorId_weekStartDate: { tutorId, weekStartDate } },
        select: { id: true, status: true, submittedAt: true },
      });

      await prisma.tutorWeekPlan.upsert({
        where: { tutorId_weekStartDate: { tutorId, weekStartDate } },
        update: { status: TutorWeekPlanStatus.SUBMITTED, submittedAt: new Date() },
        create: {
          tenantId: admin.tenantId,
          tutorId,
          weekStartDate,
          status: TutorWeekPlanStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });

      rollback.push(async () => {
        if (!existingPlan) {
          await prisma.tutorWeekPlan.delete({
            where: { tutorId_weekStartDate: { tutorId, weekStartDate } },
          }).catch(() => {});
          return;
        }

        await prisma.tutorWeekPlan.update({
          where: { id: existingPlan.id },
          data: {
            status: existingPlan.status,
            submittedAt: existingPlan.submittedAt,
          },
        }).catch(() => {});
      });
    }

    const board = await postJson("/api/v1/weekly-planning/availability-board", {
      tenantId: admin.tenantId,
      studentId: student.id,
      weekStartDate,
      subject: "Math",
      modality: "ONLINE",
      durationHours: 1,
      startHour: 8,
      endHour: 21,
    });

    if (board.status !== 200) {
      throw new Error(`Board failed: ${board.status} ${JSON.stringify(board.json)}`);
    }

    const slotWithMultipleTutors = board.json.days
      .flatMap((day) => day.slots)
      .find((slot) => {
        if (!Array.isArray(slot.availableTutors) || slot.availableTutors.length < 2) return false;
        const ids = new Set(slot.availableTutors.map((t) => t.tutorId));
        return ids.has(primaryTutorId) && ids.has(secondaryTutorId);
      });

    if (!slotWithMultipleTutors) {
      throw new Error("Multi-tutor assertion failed: no slot returned with both tutors available");
    }

    console.log("PASS: multi-tutor selection availability");
  } finally {
    while (rollback.length) {
      const fn = rollback.pop();
      await fn();
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
