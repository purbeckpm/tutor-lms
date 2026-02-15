import {
  AvailabilityExceptionKind,
  SessionModality,
  SessionRequestStatus,
  SessionStatus,
  TutorWeekPlanStatus,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { localDateKey, localMinuteOfDay, localWeekday } from "@/lib/scheduling";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  tenantId: z.string().uuid(),
  studentId: z.string().uuid(),
  weekStartDate: z.coerce.date(),
  subject: z.string().min(1),
  modality: z.nativeEnum(SessionModality),
  durationHours: z.number().int().min(1).max(4).default(1),
  startHour: z.number().int().min(0).max(23).default(8),
  endHour: z.number().int().min(1).max(24).default(21),
});

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function utcDateKey(date: Date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function overlaps(startA: number, endA: number, startB: number, endB: number) {
  return startA < endB && startB < endA;
}

function levelMatches(level: number | undefined, min?: number | null, max?: number | null) {
  if (level === undefined) return true;
  const low = min ?? Number.MIN_SAFE_INTEGER;
  const high = max ?? Number.MAX_SAFE_INTEGER;
  return level >= low && level <= high;
}

function subjectMatches(constraint: string | null | undefined, subject: string) {
  if (!constraint || constraint === "ANY") return true;
  return constraint === subject;
}

function dateKeyForWeekday(weekStartDate: Date, targetWeekday: number, timezone: string) {
  const startNoon = new Date(
    Date.UTC(
      weekStartDate.getUTCFullYear(),
      weekStartDate.getUTCMonth(),
      weekStartDate.getUTCDate(),
      12,
      0,
      0,
    ),
  );
  const weekStartWeekday = localWeekday(startNoon, timezone);
  const offsetDays = (targetWeekday - weekStartWeekday + 7) % 7;
  return utcDateKey(addDays(startNoon, offsetDays));
}

type TutorStats = {
  tutorId: string;
  tutorName: string;
  photoUrl: string | null;
  education: string | null;
  bio: string | null;
  areaServed: string | null;
  offersOnline: boolean;
  offersInPerson: boolean;
  preferenceRank: number | null;
  recentCompletedSessions: number;
  lifetimeCompletedSessions: number;
  noShowRatePct: number;
};

export async function POST(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "PARENT"]);
  if (auth.denied) return auth.denied;

  try {
    const body = schema.parse(await req.json());

    if (body.endHour <= body.startHour) {
      return NextResponse.json(
        { error: "endHour must be greater than startHour" },
        { status: 400 },
      );
    }

    const weekStart = new Date(
      Date.UTC(
        body.weekStartDate.getUTCFullYear(),
        body.weekStartDate.getUTCMonth(),
        body.weekStartDate.getUTCDate(),
        0,
        0,
        0,
      ),
    );
    const weekEndInclusive = addDays(weekStart, 6);

    const tenant = await prisma.tenant.findUnique({
      where: { id: body.tenantId },
      select: { timezone: true },
    });

    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const student = await prisma.student.findFirst({
      where: { id: body.studentId, tenantId: body.tenantId },
      include: {
        subjects: {
          where: { subject: body.subject },
          take: 1,
        },
        preferredTutors: {
          where: { subject: { in: ["ANY", body.subject] } },
          select: { tutorId: true, rank: true },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const targetLevel = student.subjects[0]?.targetLevel ?? undefined;
    const preferenceByTutorId = new Map(student.preferredTutors.map((row) => [row.tutorId, row.rank]));

    const capabilities = await prisma.tutorCapability.findMany({
      where: {
        tenantId: body.tenantId,
        subject: body.subject,
        modality: body.modality,
        isActive: true,
        tutor: { isActive: true },
      },
      select: {
        tutorId: true,
        minGradeLevel: true,
        maxGradeLevel: true,
      },
    });

    let tutorIds = capabilities
      .filter((cap) => levelMatches(targetLevel, cap.minGradeLevel, cap.maxGradeLevel))
      .map((cap) => cap.tutorId);

    const eligibleTutorCount = tutorIds.length;

    const weekStartForLookup = new Date(
      Date.UTC(
        weekStart.getUTCFullYear(),
        weekStart.getUTCMonth(),
        weekStart.getUTCDate(),
        12,
        0,
        0,
      ),
    );

    const weekStartDate = new Date(`${localDateKey(weekStartForLookup, tenant.timezone)}T00:00:00Z`);

    const submittedTutorPlans = tutorIds.length
      ? await prisma.tutorWeekPlan.findMany({
          where: {
            tenantId: body.tenantId,
            weekStartDate,
            status: TutorWeekPlanStatus.SUBMITTED,
            tutorId: { in: tutorIds },
          },
          select: { tutorId: true },
        })
      : [];

    const submittedTutorIds = new Set(submittedTutorPlans.map((row) => row.tutorId));
    tutorIds = tutorIds.filter((id) => submittedTutorIds.has(id));

    const recentCutoff = addDays(new Date(), -90);

    const [
      weeklyWindows,
      exceptions,
      pendingSessionRequests,
      pendingWeeklySlots,
      studentSessions,
      tutorSessions,
      tutorProfiles,
      completedAgg,
      noShowAgg,
      recentCompletedAgg,
    ] = await Promise.all([
      tutorIds.length
        ? prisma.tutorWeeklyAvailability.findMany({
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              modality: body.modality,
              isActive: true,
              OR: [{ subject: "ANY" }, { subject: body.subject }],
            },
            select: {
              tutorId: true,
              weekday: true,
              startMinute: true,
              endMinute: true,
              minGradeLevel: true,
              maxGradeLevel: true,
            },
          })
        : Promise.resolve([]),
      tutorIds.length
        ? prisma.tutorAvailabilityException.findMany({
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              exceptionDate: { gte: weekStart, lte: weekEndInclusive },
              isActive: true,
            },
            select: {
              tutorId: true,
              exceptionDate: true,
              kind: true,
              startMinute: true,
              endMinute: true,
              modality: true,
              subject: true,
              minGradeLevel: true,
              maxGradeLevel: true,
            },
          })
        : Promise.resolve([]),
      prisma.sessionRequest.findMany({
        where: {
          tenantId: body.tenantId,
          status: SessionRequestStatus.PENDING_REVIEW,
          preferredStartAt: {
            gte: addDays(weekStart, -1),
            lte: addDays(weekEndInclusive, 2),
          },
          modality: body.modality,
          subject: body.subject,
        },
        select: {
          preferredStartAt: true,
          accountId: true,
          createdAt: true,
        },
      }),
      prisma.weeklyPlanningRequestSlot.findMany({
        where: {
          tenantId: body.tenantId,
          modality: body.modality,
          subject: body.subject,
          weeklyPlanningRequest: {
            weekStartDate: {
              gte: weekStart,
              lte: weekEndInclusive,
            },
            status: {
              in: ["SUBMITTED", "IN_REVIEW", "SCHEDULED", "PARTIALLY_SCHEDULED"],
            },
          },
          sessionRequest: null,
        },
        select: {
          weekday: true,
          startMinute: true,
          durationHours: true,
          createdAt: true,
          weeklyPlanningRequest: {
            select: {
              weekStartDate: true,
              accountId: true,
            },
          },
        },
      }),
      prisma.tutoringSession.findMany({
        where: {
          tenantId: body.tenantId,
          studentId: body.studentId,
          status: { in: [SessionStatus.PLANNED, SessionStatus.COMPLETED] },
          startsAt: {
            gte: addDays(weekStart, -1),
            lte: addDays(weekEndInclusive, 2),
          },
        },
        select: {
          startsAt: true,
          status: true,
        },
      }),
      tutorIds.length
        ? prisma.tutoringSession.findMany({
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              status: { in: [SessionStatus.PLANNED, SessionStatus.COMPLETED] },
              startsAt: {
                gte: addDays(weekStart, -1),
                lte: addDays(weekEndInclusive, 2),
              },
            },
            select: {
              tutorId: true,
              startsAt: true,
              durationHours: true,
            },
          })
        : Promise.resolve([]),
      tutorIds.length
        ? prisma.tutor.findMany({
            where: { id: { in: tutorIds } },
            select: {
              id: true,
              photoUrl: true,
              education: true,
              bio: true,
              areaServed: true,
              offersOnline: true,
              offersInPerson: true,
              user: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
      tutorIds.length
        ? prisma.tutoringSession.groupBy({
            by: ["tutorId"],
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              status: SessionStatus.COMPLETED,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      tutorIds.length
        ? prisma.tutoringSession.groupBy({
            by: ["tutorId"],
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              status: SessionStatus.NO_SHOW,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      tutorIds.length
        ? prisma.tutoringSession.groupBy({
            by: ["tutorId"],
            where: {
              tenantId: body.tenantId,
              tutorId: { in: tutorIds },
              status: SessionStatus.COMPLETED,
              startsAt: { gte: recentCutoff },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const tutorNameById = new Map(
      tutorProfiles.map((tutor) => [tutor.id, `${tutor.user.firstName} ${tutor.user.lastName}`]),
    );
    const tutorById = new Map(tutorProfiles.map((tutor) => [tutor.id, tutor]));
    const completedByTutorId = new Map(completedAgg.map((row) => [row.tutorId, row._count._all]));
    const noShowByTutorId = new Map(noShowAgg.map((row) => [row.tutorId, row._count._all]));
    const recentCompletedByTutorId = new Map(
      recentCompletedAgg.map((row) => [row.tutorId, row._count._all]),
    );

    const tutorStatsById = new Map<string, TutorStats>();
    for (const tutorId of tutorIds) {
      const lifetimeCompletedSessions = completedByTutorId.get(tutorId) ?? 0;
      const noShowCount = noShowByTutorId.get(tutorId) ?? 0;
      const totalTracked = lifetimeCompletedSessions + noShowCount;
      const noShowRatePct = totalTracked > 0 ? Math.round((noShowCount / totalTracked) * 100) : 0;
      const tutor = tutorById.get(tutorId);

      tutorStatsById.set(tutorId, {
        tutorId,
        tutorName: tutorNameById.get(tutorId) ?? "Unknown tutor",
        photoUrl: tutor?.photoUrl ?? null,
        education: tutor?.education ?? null,
        bio: tutor?.bio ?? null,
        areaServed: tutor?.areaServed ?? null,
        offersOnline: tutor?.offersOnline ?? true,
        offersInPerson: tutor?.offersInPerson ?? false,
        preferenceRank: preferenceByTutorId.get(tutorId) ?? null,
        recentCompletedSessions: recentCompletedByTutorId.get(tutorId) ?? 0,
        lifetimeCompletedSessions,
        noShowRatePct,
      });
    }

    const weeklyByTutor = new Map<string, typeof weeklyWindows>();
    for (const window of weeklyWindows) {
      const existing = weeklyByTutor.get(window.tutorId) ?? [];
      existing.push(window);
      weeklyByTutor.set(window.tutorId, existing);
    }

    const exceptionsByTutorDate = new Map<string, typeof exceptions>();
    for (const exception of exceptions) {
      const key = `${exception.tutorId}-${utcDateKey(exception.exceptionDate)}`;
      const existing = exceptionsByTutorDate.get(key) ?? [];
      existing.push(exception);
      exceptionsByTutorDate.set(key, existing);
    }

    const weekDates = Array.from({ length: 7 }).map((_, index) => {
      const date = addDays(weekStart, index);
      return {
        index,
        weekday: new Date(
          Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12),
        ).getUTCDay(),
        dateKey: utcDateKey(date),
      };
    });

    const weekDateSet = new Set(weekDates.map((d) => d.dateKey));

    const pendingRowsByKey = new Map<string, Array<{ accountId: string; createdAt: Date }>>();

    for (const requestRow of pendingSessionRequests) {
      if (!requestRow.preferredStartAt) continue;
      const dateKey = localDateKey(requestRow.preferredStartAt, tenant.timezone);
      if (!weekDateSet.has(dateKey)) continue;

      const startMinute = Math.floor(localMinuteOfDay(requestRow.preferredStartAt, tenant.timezone) / 60) * 60;
      const key = `${dateKey}-${startMinute}`;
      const existing = pendingRowsByKey.get(key) ?? [];
      existing.push({ accountId: requestRow.accountId, createdAt: requestRow.createdAt });
      pendingRowsByKey.set(key, existing);
    }

    for (const slot of pendingWeeklySlots) {
      if (slot.startMinute === null) continue;
      const dateKey = dateKeyForWeekday(
        slot.weeklyPlanningRequest.weekStartDate,
        slot.weekday,
        tenant.timezone,
      );
      if (!weekDateSet.has(dateKey)) continue;

      const startMinute = Math.floor(slot.startMinute / 60) * 60;
      const key = `${dateKey}-${startMinute}`;
      const existing = pendingRowsByKey.get(key) ?? [];
      existing.push({
        accountId: slot.weeklyPlanningRequest.accountId,
        createdAt: slot.createdAt,
      });
      pendingRowsByKey.set(key, existing);
    }

    for (const [key, rows] of pendingRowsByKey.entries()) {
      rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      pendingRowsByKey.set(key, rows);
    }

    const confirmedByKey = new Map<string, SessionStatus>();
    for (const session of studentSessions) {
      const dateKey = localDateKey(session.startsAt, tenant.timezone);
      if (!weekDateSet.has(dateKey)) continue;
      const startMinute = Math.floor(localMinuteOfDay(session.startsAt, tenant.timezone) / 60) * 60;
      confirmedByKey.set(`${dateKey}-${startMinute}`, session.status);
    }

    const tutorSessionsByTutorDate = new Map<string, Array<{ startMinute: number; endMinute: number }>>();
    for (const session of tutorSessions) {
      const dateKey = localDateKey(session.startsAt, tenant.timezone);
      if (!weekDateSet.has(dateKey)) continue;

      const startMinute = localMinuteOfDay(session.startsAt, tenant.timezone);
      const endMinute = startMinute + session.durationHours * 60;
      const key = `${session.tutorId}-${dateKey}`;
      const existing = tutorSessionsByTutorDate.get(key) ?? [];
      existing.push({ startMinute, endMinute });
      tutorSessionsByTutorDate.set(key, existing);
    }

    const hours = Array.from({ length: body.endHour - body.startHour }).map((_, i) => body.startHour + i);

    const days = weekDates.map((day) => {
      const slots = hours.map((hour) => {
        const startMinute = hour * 60;
        const endMinute = startMinute + body.durationHours * 60;

        const availableTutorIds: string[] = [];

        for (const tutorId of tutorIds) {
          const windows = weeklyByTutor.get(tutorId) ?? [];
          const dayWindows = windows.filter((window) => window.weekday === day.weekday);

          let available = dayWindows.some(
            (window) =>
              window.startMinute <= startMinute &&
              window.endMinute >= endMinute &&
              levelMatches(targetLevel, window.minGradeLevel, window.maxGradeLevel),
          );

          const tutorExceptions = exceptionsByTutorDate.get(`${tutorId}-${day.dateKey}`) ?? [];

          for (const exception of tutorExceptions) {
            const exceptionStart = exception.startMinute ?? 0;
            const exceptionEnd = exception.endMinute ?? 24 * 60;
            if (!overlaps(startMinute, endMinute, exceptionStart, exceptionEnd)) continue;

            const modalityOk = !exception.modality || exception.modality === body.modality;
            const subjectOk = subjectMatches(exception.subject, body.subject);
            const levelOk = levelMatches(targetLevel, exception.minGradeLevel, exception.maxGradeLevel);

            if (!modalityOk || !subjectOk || !levelOk) continue;

            if (exception.kind === AvailabilityExceptionKind.BLOCK) available = false;
            if (exception.kind === AvailabilityExceptionKind.EXTRA) available = true;
          }

          if (available) {
            const conflictingSessions = tutorSessionsByTutorDate.get(`${tutorId}-${day.dateKey}`) ?? [];
            const hasConflict = conflictingSessions.some((session) =>
              overlaps(startMinute, endMinute, session.startMinute, session.endMinute),
            );
            if (!hasConflict) availableTutorIds.push(tutorId);
          }
        }

        const availableTutors = availableTutorIds
          .map((tutorId) => tutorStatsById.get(tutorId))
          .filter((row): row is TutorStats => Boolean(row))
          .sort((a, b) => {
            const aRank = a.preferenceRank ?? 999;
            const bRank = b.preferenceRank ?? 999;
            if (aRank !== bRank) return aRank - bRank;
            if (a.recentCompletedSessions !== b.recentCompletedSessions) {
              return b.recentCompletedSessions - a.recentCompletedSessions;
            }
            if (a.noShowRatePct !== b.noShowRatePct) return a.noShowRatePct - b.noShowRatePct;
            if (a.lifetimeCompletedSessions !== b.lifetimeCompletedSessions) {
              return b.lifetimeCompletedSessions - a.lifetimeCompletedSessions;
            }
            return a.tutorName.localeCompare(b.tutorName);
          });

        const key = `${day.dateKey}-${startMinute}`;
        const confirmed = confirmedByKey.get(key);
        const pendingRows = pendingRowsByKey.get(key) ?? [];
        const pendingRequestCount = pendingRows.length;
        const ownPendingRequestCount = pendingRows.filter(
          (row) => row.accountId === student.accountId,
        ).length;
        const ownQueuePositionRaw = pendingRows.findIndex(
          (row) => row.accountId === student.accountId,
        );
        const ownQueuePosition = ownQueuePositionRaw >= 0 ? ownQueuePositionRaw + 1 : null;
        const nextQueuePosition = ownQueuePosition ?? pendingRequestCount + 1;

        const status = confirmed
          ? "CONFIRMED"
          : pendingRequestCount > 0
            ? "REQUESTED"
            : availableTutors.length > 0
              ? "OPEN"
              : "UNAVAILABLE";

        return {
          startMinute,
          durationHours: body.durationHours,
          status,
          availableTutorCount: availableTutors.length,
          availableTutors,
          pendingRequestCount,
          ownPendingRequestCount,
          ownQueuePosition,
          nextQueuePosition,
          requestedStatus:
            pendingRequestCount > 0
              ? ownPendingRequestCount > 0
                ? "PENDING_YOURS"
                : "PENDING_OTHERS"
              : null,
          confirmedStatus: confirmed ?? null,
        };
      });

      return {
        weekday: day.weekday,
        date: day.dateKey,
        slots,
      };
    });

    return NextResponse.json({
      tenantId: body.tenantId,
      studentId: body.studentId,
      timezone: tenant.timezone,
      subject: body.subject,
      modality: body.modality,
      durationHours: body.durationHours,
      startHour: body.startHour,
      endHour: body.endHour,
      weekStartDate: utcDateKey(weekStart),
      eligibleTutorCount,
      submittedTutorCount: tutorIds.length,
      days,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid payload", issues: error.issues },
        { status: 400 },
      );
    }

    throw error;
  }
}
