import { SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  tenantId: z.string().uuid(),
  tutorId: z.string().uuid(),
  weekday: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  modality: z.nativeEnum(SessionModality),
  subject: z.string().min(1).default("ANY"),
  minGradeLevel: z.number().int().min(1).max(13).optional(),
  maxGradeLevel: z.number().int().min(1).max(13).optional(),
  isActive: z.boolean().default(true),
});

const deleteSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
});

export async function GET(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const tutorId = url.searchParams.get("tutorId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const items = await prisma.tutorWeeklyAvailability.findMany({
    where: {
      tenantId,
      ...(tutorId ? { tutorId } : {}),
    },
    orderBy: [{ tutorId: "asc" }, { weekday: "asc" }, { startMinute: "asc" }],
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  try {
    const body = createSchema.parse(await req.json());

    if (body.endMinute <= body.startMinute) {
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

    const item = await prisma.tutorWeeklyAvailability.create({
      data: body,
    });

    await prisma.tutorWeekPlan.updateMany({
      where: {
        tenantId: body.tenantId,
        tutorId: body.tutorId,
        status: "SUBMITTED",
      },
      data: {
        status: "DRAFT",
        submittedAt: null,
      },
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
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  try {
    const body = deleteSchema.parse(await req.json());

    const item = await prisma.tutorWeeklyAvailability.findFirst({
      where: { id: body.id, tenantId: body.tenantId },
      select: { id: true, tutorId: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Availability row not found" }, { status: 404 });
    }

    await prisma.tutorWeeklyAvailability.delete({ where: { id: body.id } });

    await prisma.tutorWeekPlan.updateMany({
      where: {
        tenantId: body.tenantId,
        tutorId: item.tutorId,
        status: "SUBMITTED",
      },
      data: {
        status: "DRAFT",
        submittedAt: null,
      },
    });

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
