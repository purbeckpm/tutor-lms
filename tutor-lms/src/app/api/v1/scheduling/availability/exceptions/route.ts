import { AvailabilityExceptionKind, SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  tenantId: z.string().uuid(),
  tutorId: z.string().uuid(),
  exceptionDate: z.coerce.date(),
  kind: z.nativeEnum(AvailabilityExceptionKind),
  startMinute: z.number().int().min(0).max(1439).optional(),
  endMinute: z.number().int().min(1).max(1440).optional(),
  modality: z.nativeEnum(SessionModality).optional(),
  subject: z.string().min(1).optional(),
  minGradeLevel: z.number().int().min(1).max(13).optional(),
  maxGradeLevel: z.number().int().min(1).max(13).optional(),
  notes: z.string().optional(),
  isActive: z.boolean().default(true),
});

const deleteSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const tutorId = url.searchParams.get("tutorId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const items = await prisma.tutorAvailabilityException.findMany({
    where: {
      tenantId,
      ...(tutorId ? { tutorId } : {}),
      ...(from || to
        ? {
            exceptionDate: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ tutorId: "asc" }, { exceptionDate: "asc" }, { startMinute: "asc" }],
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  try {
    const body = createSchema.parse(await req.json());

    if (body.startMinute !== undefined && body.endMinute !== undefined && body.endMinute <= body.startMinute) {
      return NextResponse.json(
        { error: "endMinute must be greater than startMinute" },
        { status: 400 },
      );
    }

    if (
      body.minGradeLevel !== undefined &&
      body.maxGradeLevel !== undefined &&
      body.maxGradeLevel < body.minGradeLevel
    ) {
      return NextResponse.json(
        { error: "maxGradeLevel must be >= minGradeLevel" },
        { status: 400 },
      );
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: body.tutorId, tenantId: body.tenantId },
      select: { id: true },
    });

    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    const item = await prisma.tutorAvailabilityException.create({
      data: body,
    });

    return NextResponse.json(item, { status: 201 });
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

export async function DELETE(req: Request) {
  try {
    const body = deleteSchema.parse(await req.json());

    const item = await prisma.tutorAvailabilityException.findFirst({
      where: { id: body.id, tenantId: body.tenantId },
      select: { id: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Availability exception not found" }, { status: 404 });
    }

    await prisma.tutorAvailabilityException.delete({ where: { id: body.id } });

    return NextResponse.json({ ok: true });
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
