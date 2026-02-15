import {
  PrismaClient,
  SessionModality,
  WeeklyPlanningRequestSource,
  WeeklyPlanningRequestStatus,
  WeeklyPlanningSlotFlexibility,
} from "@prisma/client";

const prisma = new PrismaClient();
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function nextMondayUtc() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
  const day = d.getUTCDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + daysUntilMonday);
  return d;
}

function localParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday: WEEKDAY_MAP[map.weekday] ?? -1,
  };
}

async function postJson(path, payload, role = "ADMIN") {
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
  const admin = await prisma.user.findFirst({
    where: { email: "admin@demo.local" },
    select: { id: true, tenantId: true },
  });
  if (!admin) throw new Error("Missing seeded admin user");

  const tenant = await prisma.tenant.findUnique({
    where: { id: admin.tenantId },
    select: { timezone: true },
  });
  if (!tenant) throw new Error("Missing tenant");

  const student = await prisma.student.findFirst({
    where: { tenantId: admin.tenantId },
    select: { id: true, accountId: true },
  });
  if (!student) throw new Error("Missing seeded student");

  const tutor = await prisma.tutor.findFirst({
    where: { tenantId: admin.tenantId, isActive: true },
    select: { id: true },
  });
  if (!tutor) throw new Error("Missing seeded tutor");

  const weekStartDate = nextMondayUtc();
  const weekday = 1;
  const startMinute = 23 * 60;

  const weekly = await prisma.weeklyPlanningRequest.create({
    data: {
      tenantId: admin.tenantId,
      accountId: student.accountId,
      studentId: student.id,
      requestedByUserId: admin.id,
      preferredTutorId: tutor.id,
      weekStartDate,
      status: WeeklyPlanningRequestStatus.SUBMITTED,
      source: WeeklyPlanningRequestSource.ADMIN,
      totalRequestedHours: 1,
      notes: "qa: timezone boundary materialize",
      slots: {
        create: {
          tenantId: admin.tenantId,
          weekday,
          startMinute,
          durationHours: 1,
          subject: "Math",
          targetLevel: 8,
          modality: SessionModality.ONLINE,
          flexibility: WeeklyPlanningSlotFlexibility.EXACT_HOUR,
          requestedTutorId: tutor.id,
          notes: "qa slot",
        },
      },
    },
    include: { slots: { take: 1 } },
  });

  const materialize = await postJson(
    `/api/v1/weekly-planning/requests/${weekly.id}/materialize`,
    {
      tenantId: admin.tenantId,
      reviewerUserId: admin.id,
      updateStatus: "IN_REVIEW",
    },
    "ADMIN",
  );

  if (materialize.status !== 200 || !materialize.json.items?.[0]?.id) {
    throw new Error(`Materialize failed: ${JSON.stringify(materialize)}`);
  }

  const sessionRequestId = materialize.json.items[0].id;

  const sessionRequest = await prisma.sessionRequest.findUnique({
    where: { id: sessionRequestId },
    select: { preferredStartAt: true, weeklyPlanningSlotId: true },
  });

  if (!sessionRequest?.preferredStartAt) {
    throw new Error("Missing preferredStartAt after materialization");
  }

  const local = localParts(sessionRequest.preferredStartAt, tenant.timezone);
  const expectedHour = Math.floor(startMinute / 60);
  const expectedMinute = startMinute % 60;

  if (local.hour !== expectedHour || local.minute !== expectedMinute || local.weekday !== weekday) {
    throw new Error(
      `Timezone alignment mismatch: expected weekday/hour/min ${weekday}/${expectedHour}/${expectedMinute}, got ${local.weekday}/${local.hour}/${local.minute}`,
    );
  }

  await prisma.sessionRequest.deleteMany({ where: { weeklyPlanningSlotId: weekly.slots[0].id } });
  await prisma.weeklyPlanningRequest.delete({ where: { id: weekly.id } });

  console.log("PASS: timezone boundary materialization alignment");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
