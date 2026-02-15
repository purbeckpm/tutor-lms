import { PrismaClient, SessionModality, SessionRequestSource, SessionRequestStatus, TutorWeekPlanStatus } from "@prisma/client";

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

function addHours(date, hours) {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

function localParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}

function utcFromLocalDateTime(args, timezone) {
  let guess = Date.UTC(args.year, args.month - 1, args.day, args.hour, args.minute, 0);

  for (let i = 0; i < 5; i += 1) {
    const actual = localParts(new Date(guess), timezone);
    const desiredAsUtc = Date.UTC(args.year, args.month - 1, args.day, args.hour, args.minute, 0);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      0,
    );

    const diff = desiredAsUtc - actualAsUtc;
    if (diff === 0) break;
    guess += diff;
  }

  return new Date(guess);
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

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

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

  const tutor = await prisma.tutor.findFirst({
    where: { tenantId: admin.tenantId, isActive: true },
    select: { id: true },
  });

  if (!student || !tutor) throw new Error("Missing seeded student/tutor");

  const weekStartDate = nextMondayUtc();

  await prisma.tutorWeekPlan.upsert({
    where: {
      tutorId_weekStartDate: {
        tutorId: tutor.id,
        weekStartDate,
      },
    },
    update: { status: TutorWeekPlanStatus.SUBMITTED, submittedAt: new Date() },
    create: {
      tenantId: admin.tenantId,
      tutorId: tutor.id,
      weekStartDate,
      status: TutorWeekPlanStatus.SUBMITTED,
      submittedAt: new Date(),
    },
  });

  const boardInitial = await postJson("/api/v1/weekly-planning/availability-board", {
    tenantId: admin.tenantId,
    studentId: student.id,
    weekStartDate,
    subject: "Math",
    modality: "ONLINE",
    durationHours: 1,
    startHour: 8,
    endHour: 21,
  }, "PARENT");

  if (boardInitial.status !== 200) {
    throw new Error(`Board request failed (${boardInitial.status}): ${JSON.stringify(boardInitial.json)}`);
  }

  const openCandidate = boardInitial.json.days
    .flatMap((day) => day.slots.map((slot) => ({ day, slot })))
    .find(({ slot }) => slot.status === "OPEN" && slot.availableTutorCount > 0);

  if (!openCandidate) {
    throw new Error("No open slot found for contested-slot check");
  }

  const [year, month, day] = openCandidate.day.date.split("-").map(Number);
  const laneTutorId = openCandidate.slot.availableTutors[0]?.tutorId ?? tutor.id;
  const preferredStartAt = utcFromLocalDateTime(
    {
      year,
      month,
      day,
      hour: Math.floor(openCandidate.slot.startMinute / 60),
      minute: openCandidate.slot.startMinute % 60,
    },
    tenant.timezone,
  );

  const otherAccount = await prisma.account.create({
    data: {
      tenantId: admin.tenantId,
      name: `QA Queue ${Date.now()}`,
      status: "ACTIVE",
    },
    select: { id: true },
  });

  const pendingOther = await prisma.sessionRequest.create({
    data: {
      tenantId: admin.tenantId,
      accountId: otherAccount.id,
      studentId: student.id,
      requestedByUserId: admin.id,
      requestedForTutorId: laneTutorId,
      subject: "Math",
      modality: SessionModality.ONLINE,
      preferredStartAt,
      windowStartAt: preferredStartAt,
      windowEndAt: addHours(preferredStartAt, 1),
      durationHours: 1,
      source: SessionRequestSource.ADMIN,
      status: SessionRequestStatus.PENDING_REVIEW,
      notes: "qa: pending-other",
    },
    select: { id: true },
  });

  const boardAfterPending = await postJson("/api/v1/weekly-planning/availability-board", {
    tenantId: admin.tenantId,
    studentId: student.id,
    weekStartDate,
    subject: "Math",
    modality: "ONLINE",
    durationHours: 1,
    startHour: 8,
    endHour: 21,
  }, "PARENT");

  if (boardAfterPending.status !== 200) {
    throw new Error(`Board request-after-pending failed (${boardAfterPending.status}): ${JSON.stringify(boardAfterPending.json)}`);
  }

  const targetDay = boardAfterPending.json.days.find((d) => d.date === openCandidate.day.date);
  const slot = targetDay?.slots?.find((s) => s.startMinute === openCandidate.slot.startMinute);

  if (!slot || slot.pendingRequestCount < 1 || slot.requestedStatus !== "PENDING_OTHERS") {
    throw new Error(`Contested-slot assertion failed: ${JSON.stringify(slot)}`);
  }

  const older = await prisma.sessionRequest.create({
    data: {
      tenantId: admin.tenantId,
      accountId: student.accountId,
      studentId: student.id,
      requestedByUserId: admin.id,
      requestedForTutorId: laneTutorId,
      subject: "Math",
      modality: SessionModality.ONLINE,
      preferredStartAt,
      windowStartAt: preferredStartAt,
      windowEndAt: addHours(preferredStartAt, 1),
      durationHours: 1,
      source: SessionRequestSource.PARENT,
      status: SessionRequestStatus.PENDING_REVIEW,
      notes: "qa: older",
      createdAt: new Date(Date.now() - 60_000),
    },
    select: { id: true },
  });

  const newer = await prisma.sessionRequest.create({
    data: {
      tenantId: admin.tenantId,
      accountId: student.accountId,
      studentId: student.id,
      requestedByUserId: admin.id,
      requestedForTutorId: laneTutorId,
      subject: "Math",
      modality: SessionModality.ONLINE,
      preferredStartAt,
      windowStartAt: preferredStartAt,
      windowEndAt: addHours(preferredStartAt, 1),
      durationHours: 1,
      source: SessionRequestSource.PARENT,
      status: SessionRequestStatus.PENDING_REVIEW,
      notes: "qa: newer",
    },
    select: { id: true },
  });

  const review = await postJson(`/api/v1/scheduling/requests/${newer.id}/review`, {
    tenantId: admin.tenantId,
    reviewerUserId: admin.id,
    action: "APPROVE",
    tutorId: laneTutorId,
    startsAt: preferredStartAt,
  }, "ADMIN");

  if (review.status !== 409 || !String(review.json?.error ?? "").includes("older pending request")) {
    throw new Error(`First-priority assertion failed: ${JSON.stringify(review)}`);
  }

  await prisma.sessionRequest.deleteMany({
    where: {
      id: { in: [pendingOther.id, older.id, newer.id] },
    },
  });
  await prisma.account.delete({ where: { id: otherAccount.id } });

  console.log("PASS: contested pending-slot + first-request priority");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
