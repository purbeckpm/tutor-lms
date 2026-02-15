import { SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

const itemSchema = z.object({
  subject: z.string().min(1).max(120),
  modality: z.nativeEnum(SessionModality),
  minGradeLevel: z.number().int().min(1).max(13).nullable().optional(),
  maxGradeLevel: z.number().int().min(1).max(13).nullable().optional(),
});

const putSchema = z.object({
  tenantId: z.string().uuid(),
  tutorId: z.string().uuid(),
  items: z.array(itemSchema).min(1).max(80),
});

export async function PUT(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  try {
    const body = putSchema.parse(await req.json());

    for (const item of body.items) {
      if (
        item.minGradeLevel !== null &&
        item.maxGradeLevel !== null &&
        item.minGradeLevel !== undefined &&
        item.maxGradeLevel !== undefined &&
        item.maxGradeLevel < item.minGradeLevel
      ) {
        return NextResponse.json(
          { error: `maxGradeLevel must be >= minGradeLevel for ${item.subject}/${item.modality}` },
          { status: 400 },
        );
      }
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: body.tutorId, tenantId: body.tenantId },
      select: { id: true },
    });

    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.tutorCapability.updateMany({
        where: { tutorId: body.tutorId, tenantId: body.tenantId },
        data: { isActive: false },
      });

      for (const item of body.items) {
        await tx.tutorCapability.upsert({
          where: {
            tutorId_subject_modality: {
              tutorId: body.tutorId,
              subject: item.subject,
              modality: item.modality,
            },
          },
          update: {
            minGradeLevel: item.minGradeLevel ?? null,
            maxGradeLevel: item.maxGradeLevel ?? null,
            isActive: true,
          },
          create: {
            tenantId: body.tenantId,
            tutorId: body.tutorId,
            subject: item.subject,
            modality: item.modality,
            minGradeLevel: item.minGradeLevel ?? null,
            maxGradeLevel: item.maxGradeLevel ?? null,
            isActive: true,
          },
        });
      }
    });

    const items = await prisma.tutorCapability.findMany({
      where: {
        tenantId: body.tenantId,
        tutorId: body.tutorId,
        isActive: true,
      },
      orderBy: [{ subject: "asc" }, { modality: "asc" }],
    });

    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Invalid payload", issues: error.issues }, { status: 400 });
    }

    throw error;
  }
}
