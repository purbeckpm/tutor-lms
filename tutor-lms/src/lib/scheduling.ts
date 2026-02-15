import {
  AvailabilityExceptionKind,
  PrismaClient,
  SessionModality,
  SessionStatus,
} from "@prisma/client";

import { prisma } from "@/lib/prisma";

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function normalizeHour(hourLabel: string) {
  const hour = Number(hourLabel);
  if (Number.isNaN(hour)) return 0;
  if (hour === 24) return 0;
  return hour;
}

export function localDateKey(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function localWeekday(date: Date, timezone: string) {
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  }).format(date);

  return WEEKDAY_MAP[weekdayShort] ?? 0;
}

export function localMinuteOfDay(date: Date, timezone: string) {
  const hourLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    hour12: false,
  }).format(date);

  const minuteLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    minute: "2-digit",
  }).format(date);

  const hour = normalizeHour(hourLabel);
  const minute = Number(minuteLabel);
  return hour * 60 + minute;
}

function rangesOverlap(startA: number, endA: number, startB: number, endB: number) {
  return startA < endB && startB < endA;
}

function levelMatches(params: {
  targetLevel?: number;
  minGradeLevel?: number | null;
  maxGradeLevel?: number | null;
}) {
  if (params.targetLevel === undefined) return true;
  const min = params.minGradeLevel ?? Number.MIN_SAFE_INTEGER;
  const max = params.maxGradeLevel ?? Number.MAX_SAFE_INTEGER;
  return params.targetLevel >= min && params.targetLevel <= max;
}

function subjectMatches(subjectConstraint: string | null | undefined, subject: string) {
  if (!subjectConstraint) return true;
  if (subjectConstraint === "ANY") return true;
  return subjectConstraint === subject;
}

type AvailabilityCheckParams = {
  tenantId: string;
  tutorId: string;
  subject: string;
  modality: SessionModality;
  startsAt: Date;
  durationHours?: number;
  targetLevel?: number;
  prismaClient?: PrismaClient;
};

export async function checkTutorAvailability(params: AvailabilityCheckParams) {
  const client = params.prismaClient ?? prisma;
  const durationHours = params.durationHours ?? 1;

  const tenant = await client.tenant.findUnique({
    where: { id: params.tenantId },
    select: { timezone: true },
  });

  if (!tenant) {
    return { available: false, reason: "Tenant not found" };
  }

  const timezone = tenant.timezone;
  const weekday = localWeekday(params.startsAt, timezone);
  const startMinute = localMinuteOfDay(params.startsAt, timezone);
  const endMinute = startMinute + durationHours * 60;
  const localDay = localDateKey(params.startsAt, timezone);

  const weeklyWindows = await client.tutorWeeklyAvailability.findMany({
    where: {
      tenantId: params.tenantId,
      tutorId: params.tutorId,
      weekday,
      modality: params.modality,
      isActive: true,
      OR: [{ subject: "ANY" }, { subject: params.subject }],
    },
  });

  const weeklyMatch = weeklyWindows.some(
    (window) =>
      window.startMinute <= startMinute &&
      window.endMinute >= endMinute &&
      levelMatches({
        targetLevel: params.targetLevel,
        minGradeLevel: window.minGradeLevel,
        maxGradeLevel: window.maxGradeLevel,
      }),
  );

  const exceptions = await client.tutorAvailabilityException.findMany({
    where: {
      tenantId: params.tenantId,
      tutorId: params.tutorId,
      exceptionDate: new Date(localDay),
      isActive: true,
    },
  });

  let available = weeklyMatch;

  for (const exception of exceptions) {
    const exceptionStart = exception.startMinute ?? 0;
    const exceptionEnd = exception.endMinute ?? 24 * 60;
    const overlap = rangesOverlap(startMinute, endMinute, exceptionStart, exceptionEnd);
    if (!overlap) continue;

    const modalityMatches = !exception.modality || exception.modality === params.modality;
    const exceptionSubjectMatches = subjectMatches(exception.subject, params.subject);
    const levelOk = levelMatches({
      targetLevel: params.targetLevel,
      minGradeLevel: exception.minGradeLevel,
      maxGradeLevel: exception.maxGradeLevel,
    });

    if (!modalityMatches || !exceptionSubjectMatches || !levelOk) continue;

    if (exception.kind === AvailabilityExceptionKind.BLOCK) {
      available = false;
    }

    if (exception.kind === AvailabilityExceptionKind.EXTRA) {
      available = true;
    }
  }

  if (!available) {
    return { available: false, reason: "Outside tutor availability windows" };
  }

  const horizonStart = new Date(params.startsAt.getTime() - 12 * 60 * 60 * 1000);
  const horizonEnd = new Date(params.startsAt.getTime() + 12 * 60 * 60 * 1000);

  const nearbySessions = await client.tutoringSession.findMany({
    where: {
      tenantId: params.tenantId,
      tutorId: params.tutorId,
      startsAt: { gte: horizonStart, lte: horizonEnd },
      status: { in: [SessionStatus.PLANNED, SessionStatus.COMPLETED] },
    },
    select: {
      id: true,
      startsAt: true,
      durationHours: true,
    },
  });

  const requestedStart = params.startsAt.getTime();
  const requestedEnd = requestedStart + durationHours * 60 * 60 * 1000;

  const conflict = nearbySessions.find((session) => {
    const existingStart = session.startsAt.getTime();
    const existingEnd = existingStart + session.durationHours * 60 * 60 * 1000;
    return requestedStart < existingEnd && existingStart < requestedEnd;
  });

  if (conflict) {
    return { available: false, reason: "Conflicts with existing tutor session" };
  }

  return { available: true, reason: null as string | null };
}
