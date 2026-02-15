import { SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";
import { checkTutorAvailability } from "@/lib/scheduling";

const schema = z.object({
  tenantId: z.string().uuid(),
  subject: z.string().min(1),
  modality: z.nativeEnum(SessionModality),
  startsAt: z.coerce.date().optional(),
  windowStartAt: z.coerce.date().optional(),
  windowEndAt: z.coerce.date().optional(),
  studentId: z.string().uuid().optional(),
  targetLevel: z.number().int().min(1).max(13).optional(),
  durationHours: z.number().int().min(1).max(4).default(1),
  limit: z.number().int().min(1).max(40).default(12),
});

function isTopOfHour(d: Date) {
  return d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
}

function alignToNextHour(date: Date) {
  const aligned = new Date(date);
  aligned.setUTCMinutes(0, 0, 0);
  if (aligned.getTime() < date.getTime()) {
    aligned.setUTCHours(aligned.getUTCHours() + 1);
  }
  return aligned;
}

function computeBaseScore(params: {
  preferenceRank?: number;
  targetLevel?: number;
  minGradeLevel?: number | null;
  maxGradeLevel?: number | null;
}) {
  let score = 0;

  if (params.preferenceRank !== undefined) {
    score += Math.max(50, 120 - params.preferenceRank * 10);
  }

  if (params.targetLevel !== undefined) {
    const min = params.minGradeLevel ?? Number.MIN_SAFE_INTEGER;
    const max = params.maxGradeLevel ?? Number.MAX_SAFE_INTEGER;
    if (params.targetLevel >= min && params.targetLevel <= max) score += 35;
    else score -= 30;
  } else {
    score += 10;
  }

  return score;
}

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());

    if (body.startsAt && !isTopOfHour(body.startsAt)) {
      return NextResponse.json(
        { error: "startsAt must be exactly on the hour" },
        { status: 400 },
      );
    }

    if (body.windowStartAt && !isTopOfHour(body.windowStartAt)) {
      return NextResponse.json(
        { error: "windowStartAt must be exactly on the hour" },
        { status: 400 },
      );
    }

    if (body.windowEndAt && !isTopOfHour(body.windowEndAt)) {
      return NextResponse.json(
        { error: "windowEndAt must be exactly on the hour" },
        { status: 400 },
      );
    }

    const student = body.studentId
      ? await prisma.student.findFirst({
          where: { id: body.studentId, tenantId: body.tenantId },
          include: {
            subjects: { where: { subject: body.subject }, take: 1 },
            preferredTutors: {
              where: { subject: { in: ["ANY", body.subject] } },
              orderBy: { rank: "asc" },
            },
          },
        })
      : null;

    if (body.studentId && !student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const targetLevel = body.targetLevel ?? student?.subjects[0]?.targetLevel ?? undefined;

    const capabilities = await prisma.tutorCapability.findMany({
      where: {
        tenantId: body.tenantId,
        subject: body.subject,
        modality: body.modality,
        isActive: true,
        tutor: { isActive: true },
      },
      include: {
        tutor: {
          include: {
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    const preferenceByTutorId = new Map(
      (student?.preferredTutors ?? []).map((pref) => [pref.tutorId, pref.rank]),
    );

    const rankedTutors = capabilities
      .map((capability) => {
        const preferenceRank = preferenceByTutorId.get(capability.tutorId);
        const baseScore = computeBaseScore({
          preferenceRank,
          targetLevel,
          minGradeLevel: capability.minGradeLevel,
          maxGradeLevel: capability.maxGradeLevel,
        });

        return {
          tutorId: capability.tutorId,
          tutorName: `${capability.tutor.user.firstName} ${capability.tutor.user.lastName}`,
          preferenceRank,
          baseScore,
          minGradeLevel: capability.minGradeLevel,
          maxGradeLevel: capability.maxGradeLevel,
        };
      })
      .sort((a, b) => b.baseScore - a.baseScore);

    const now = new Date();
    const defaultWindowStart = alignToNextHour(now);
    const defaultWindowEnd = new Date(defaultWindowStart.getTime() + 7 * 24 * 60 * 60 * 1000);

    const windowStart = body.startsAt ?? body.windowStartAt ?? defaultWindowStart;
    const windowEnd = body.startsAt
      ? new Date(body.startsAt.getTime() + body.durationHours * 60 * 60 * 1000)
      : body.windowEndAt ?? defaultWindowEnd;

    if (windowEnd <= windowStart) {
      return NextResponse.json(
        { error: "windowEndAt must be after windowStartAt" },
        { status: 400 },
      );
    }

    const slotsToCheck: Date[] = [];
    if (body.startsAt) {
      slotsToCheck.push(body.startsAt);
    } else {
      const cursor = new Date(windowStart);
      let guard = 0;
      while (cursor < windowEnd && guard < 400) {
        slotsToCheck.push(new Date(cursor));
        cursor.setUTCHours(cursor.getUTCHours() + 1);
        guard += 1;
      }
    }

    const candidates: Array<{
      startsAt: Date;
      tutorId: string;
      tutorName: string;
      score: number;
      preferenceRank: number | null;
      reason: string;
    }> = [];

    for (const slot of slotsToCheck) {
      for (const tutor of rankedTutors) {
        const availability = await checkTutorAvailability({
          tenantId: body.tenantId,
          tutorId: tutor.tutorId,
          subject: body.subject,
          modality: body.modality,
          startsAt: slot,
          durationHours: body.durationHours,
          targetLevel,
        });

        if (!availability.available) continue;

        candidates.push({
          startsAt: slot,
          tutorId: tutor.tutorId,
          tutorName: tutor.tutorName,
          score: tutor.baseScore,
          preferenceRank: tutor.preferenceRank ?? null,
          reason: tutor.preferenceRank ? "preferred+capability+availability" : "capability+availability",
        });

        if (candidates.length >= body.limit) break;
      }

      if (candidates.length >= body.limit) break;
    }

    return NextResponse.json({
      tenantId: body.tenantId,
      subject: body.subject,
      modality: body.modality,
      durationHours: body.durationHours,
      windowStartAt: windowStart,
      windowEndAt: windowEnd,
      candidates,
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
