import { SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const schema = z.object({
  tenantId: z.string().uuid(),
  studentId: z.string().uuid(),
  subject: z.string().min(1),
  modality: z.nativeEnum(SessionModality),
  limit: z.number().int().min(1).max(25).default(10),
});

function computeScore(params: {
  isPreferred: boolean;
  rank?: number;
  targetLevel?: number | null;
  minGradeLevel?: number | null;
  maxGradeLevel?: number | null;
}) {
  let score = 0;
  const reasons: string[] = [];

  if (params.isPreferred) {
    score += 100;
    if (params.rank) score += Math.max(0, 15 - params.rank * 3);
    reasons.push("preferred tutor");
  }

  if (params.targetLevel == null) {
    score += 10;
    reasons.push("no level constraint");
  } else if (params.minGradeLevel == null && params.maxGradeLevel == null) {
    score += 15;
    reasons.push("general level support");
  } else {
    const min = params.minGradeLevel ?? Number.MIN_SAFE_INTEGER;
    const max = params.maxGradeLevel ?? Number.MAX_SAFE_INTEGER;
    if (params.targetLevel >= min && params.targetLevel <= max) {
      score += 40;
      reasons.push("level match");
    } else {
      score -= 25;
      reasons.push("level mismatch");
    }
  }

  return { score, reasons };
}

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());

    const student = await prisma.student.findFirst({
      where: { id: body.studentId, tenantId: body.tenantId },
      include: {
        subjects: {
          where: { subject: body.subject },
          take: 1,
        },
        preferredTutors: {
          where: { subject: { in: ["ANY", body.subject] } },
          orderBy: { rank: "asc" },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const capabilities = await prisma.tutorCapability.findMany({
      where: {
        tenantId: body.tenantId,
        subject: body.subject,
        modality: body.modality,
        isActive: true,
        tutor: {
          isActive: true,
        },
      },
      include: {
        tutor: {
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });

    const targetLevel = student.subjects[0]?.targetLevel;
    const preferenceByTutorId = new Map(
      student.preferredTutors.map((pref) => [pref.tutorId, pref.rank]),
    );

    const recommendations = capabilities
      .map((capability) => {
        const rank = preferenceByTutorId.get(capability.tutorId);
        const scoreCard = computeScore({
          isPreferred: rank !== undefined,
          rank,
          targetLevel,
          minGradeLevel: capability.minGradeLevel,
          maxGradeLevel: capability.maxGradeLevel,
        });

        return {
          tutorId: capability.tutorId,
          tutorName: `${capability.tutor.user.firstName} ${capability.tutor.user.lastName}`,
          subject: capability.subject,
          modality: capability.modality,
          minGradeLevel: capability.minGradeLevel,
          maxGradeLevel: capability.maxGradeLevel,
          isPreferred: rank !== undefined,
          preferenceRank: rank ?? null,
          score: scoreCard.score,
          reasons: scoreCard.reasons,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, body.limit);

    return NextResponse.json({
      studentId: student.id,
      subject: body.subject,
      modality: body.modality,
      recommendations,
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
