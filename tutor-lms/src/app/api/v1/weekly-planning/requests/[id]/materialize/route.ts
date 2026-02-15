import {
  SessionRequestSource,
  SessionRequestStatus,
  WeeklyPlanningRequestStatus,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const materializeSchema = z.object({
  tenantId: z.string().uuid(),
  reviewerUserId: z.string().uuid().optional(),
  updateStatus: z
    .nativeEnum(WeeklyPlanningRequestStatus)
    .default(WeeklyPlanningRequestStatus.IN_REVIEW),
});

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function minuteToTime(startMinute: number | null | undefined) {
  const minute = startMinute ?? 16 * 60;
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return { h, m };
}

function localParts(date: Date, timezone: string) {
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

function utcFromLocalDateTime(
  args: { year: number; month: number; day: number; hour: number; minute: number },
  timezone: string,
) {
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

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function localWeekday(date: Date, timezone: string) {
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  }).format(date);

  return WEEKDAY_MAP[weekdayShort] ?? 0;
}

function localDateForWeekday(weekStartDate: Date, targetWeekday: number, timezone: string) {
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
  const day = addDays(startNoon, offsetDays);

  return {
    year: day.getUTCFullYear(),
    month: day.getUTCMonth() + 1,
    day: day.getUTCDate(),
  };
}

function nextLocalDate(args: { year: number; month: number; day: number }) {
  const noon = new Date(Date.UTC(args.year, args.month - 1, args.day, 12, 0, 0));
  const next = addDays(noon, 1);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN"]);
  if (auth.denied) return auth.denied;

  try {
    const body = materializeSchema.parse(await req.json());
    const { id } = await params;

    const weekly = await prisma.weeklyPlanningRequest.findFirst({
      where: {
        id,
        tenantId: body.tenantId,
      },
      include: {
        slots: {
          orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
        },
      },
    });

    if (!weekly) {
      return NextResponse.json({ error: "Weekly planning request not found" }, { status: 404 });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: body.tenantId },
      select: { timezone: true },
    });

    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const created = await prisma.$transaction(async (tx) => {
      const createdRequests = [] as Array<{ id: string }>;

      for (const slot of weekly.slots) {
        const existing = await tx.sessionRequest.findFirst({
          where: {
            tenantId: weekly.tenantId,
            weeklyPlanningSlotId: slot.id,
          },
          select: { id: true },
        });

        if (existing) {
          createdRequests.push(existing);
          continue;
        }

        const localDate = localDateForWeekday(weekly.weekStartDate, slot.weekday, tenant.timezone);
        const { h, m } = minuteToTime(slot.startMinute);

        const preferredStartAt = utcFromLocalDateTime(
          {
            ...localDate,
            hour: h,
            minute: m,
          },
          tenant.timezone,
        );

        const windowStartAt = utcFromLocalDateTime(
          {
            ...localDate,
            hour: 0,
            minute: 0,
          },
          tenant.timezone,
        );

        const nextDate = nextLocalDate(localDate);
        const windowEndAt = utcFromLocalDateTime(
          {
            ...nextDate,
            hour: 0,
            minute: 0,
          },
          tenant.timezone,
        );

        const request = await tx.sessionRequest.create({
          data: {
            tenantId: weekly.tenantId,
            accountId: weekly.accountId,
            studentId: weekly.studentId,
            requestedByUserId: weekly.requestedByUserId,
            requestedForTutorId: slot.requestedTutorId ?? weekly.preferredTutorId,
            subject: slot.subject,
            targetLevel: slot.targetLevel,
            modality: slot.modality,
            preferredStartAt,
            windowStartAt,
            windowEndAt,
            durationHours: slot.durationHours,
            source:
              weekly.source === "PARENT"
                ? SessionRequestSource.PARENT
                : weekly.source === "ADMIN"
                  ? SessionRequestSource.ADMIN
                  : SessionRequestSource.OWNER,
            status: SessionRequestStatus.PENDING_REVIEW,
            notes: slot.notes ?? weekly.notes,
            weeklyPlanningSlotId: slot.id,
          },
          select: { id: true },
        });

        createdRequests.push(request);
      }

      await tx.weeklyPlanningRequest.update({
        where: { id: weekly.id },
        data: {
          status: body.updateStatus,
          notes: weekly.notes,
        },
      });

      return createdRequests;
    });

    await recordAuditEvent(prisma, {
      tenantId: body.tenantId,
      actorUserId: body.reviewerUserId,
      actorRole: auth.role,
      entityType: "WEEKLY_PLANNING_REQUEST",
      entityId: weekly.id,
      action: "MATERIALIZED",
      summary: "Weekly planning request materialized into session requests",
      metadata: {
        createdSessionRequests: created.length,
        updateStatus: body.updateStatus,
      },
    });

    return NextResponse.json({ createdSessionRequests: created.length, items: created });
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
