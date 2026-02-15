import {
  SessionRequestSource,
  SessionRequestStatus,
  WeeklyPlanningRequestStatus,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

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

function toDateAtMinute(weekStartDate: Date, weekday: number, startMinute: number | null | undefined) {
  const day = addDays(weekStartDate, weekday);
  const { h, m } = minuteToTime(startMinute);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m, 0));
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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

        const preferredStartAt = toDateAtMinute(weekly.weekStartDate, slot.weekday, slot.startMinute);
        const windowStartAt = addDays(weekly.weekStartDate, slot.weekday);
        const windowEndAt = addDays(windowStartAt, 1);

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
