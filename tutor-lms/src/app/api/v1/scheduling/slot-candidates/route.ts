import { SessionModality, SessionStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const schema = z.object({
  tenantId: z.string().uuid(),
  subject: z.string().min(1),
  modality: z.nativeEnum(SessionModality),
  startsAt: z.coerce.date(),
  studentId: z.string().uuid().optional(),
  targetLevel: z.number().int().min(1).max(13).optional(),
  limit: z.number().int().min(1).max(30).default(10),
});

function isTopOfHour(d: Date) {
  return d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
}

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());

    if (!isTopOfHour(body.startsAt)) {
      return NextResponse.json(
        { error: "startsAt must be exactly on the hour" },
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

    const tutorIds = capabilities.map((capability) => capability.tutorId);

    const busyTutorIds = new Set(
      (
        await prisma.tutoringSession.findMany({
          where: {
            tenantId: body.tenantId,
            tutorId: { in: tutorIds },
            startsAt: body.startsAt,
            status: { in: [SessionStatus.PLANNED, SessionStatus.COMPLETED] },
          },
          select: { tutorId: true },
        })
      ).map((session) => session.tutorId),
    );

    const targetLevel = body.targetLevel ?? student?.subjects[0]?.targetLevel ?? undefined;
    const preferenceByTutorId = new Map(
      (student?.preferredTutors ?? []).map((pref) => [pref.tutorId, pref.rank]),
    );

    const candidates = capabilities
      .filter((capability) => !busyTutorIds.has(capability.tutorId))
      .map((capability) => {
        const rank = preferenceByTutorId.get(capability.tutorId);
        const preferred = rank !== undefined;

        let score = 0;
        if (preferred) score += 100 - rank * 5;
        if (targetLevel === undefined) {
          score += 15;
        } else {
          const min = capability.minGradeLevel ?? Number.MIN_SAFE_INTEGER;
          const max = capability.maxGradeLevel ?? Number.MAX_SAFE_INTEGER;
          if (targetLevel >= min && targetLevel <= max) score += 40;
          else score -= 20;
        }

        return {
          tutorId: capability.tutorId,
          tutorName: `${capability.tutor.user.firstName} ${capability.tutor.user.lastName}`,
          subject: capability.subject,
          modality: capability.modality,
          minGradeLevel: capability.minGradeLevel,
          maxGradeLevel: capability.maxGradeLevel,
          preferred,
          preferenceRank: rank ?? null,
          score,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, body.limit);

    return NextResponse.json({
      tenantId: body.tenantId,
      startsAt: body.startsAt,
      subject: body.subject,
      modality: body.modality,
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
