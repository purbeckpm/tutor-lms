import { AvailabilityExceptionKind, SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { localDateKey, localWeekday } from "@/lib/scheduling";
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

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function weekStartDateFromLocalDate(date: Date, timezone: string) {
  const localKey = localDateKey(date, timezone);
  const localNoon = new Date(`${localKey}T12:00:00Z`);
  const weekday = localWeekday(localNoon, timezone);
  const daysFromMonday = (weekday + 6) % 7;
  const monday = addDays(localNoon, -daysFromMonday);
  const mondayKey = localDateKey(monday, timezone);
  return new Date(`${mondayKey}T00:00:00Z`);
}

export async function GET(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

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
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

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

    const tenant = await prisma.tenant.findUnique({
      where: { id: body.tenantId },
      select: { timezone: true },
    });

    if (tenant) {
      const weekStartDate = weekStartDateFromLocalDate(body.exceptionDate, tenant.timezone);
      await prisma.tutorWeekPlan.updateMany({
        where: {
          tenantId: body.tenantId,
          tutorId: body.tutorId,
          weekStartDate,
          status: "SUBMITTED",
        },
        data: {
          status: "DRAFT",
          submittedAt: null,
        },
      });
    }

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

    const item = await prisma.tutorAvailabilityException.findFirst({
      where: { id: body.id, tenantId: body.tenantId },
      select: { id: true, tutorId: true, exceptionDate: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Availability exception not found" }, { status: 404 });
    }

    await prisma.tutorAvailabilityException.delete({ where: { id: body.id } });

    const tenant = await prisma.tenant.findUnique({
      where: { id: body.tenantId },
      select: { timezone: true },
    });

    if (tenant) {
      const weekStartDate = weekStartDateFromLocalDate(item.exceptionDate, tenant.timezone);
      await prisma.tutorWeekPlan.updateMany({
        where: {
          tenantId: body.tenantId,
          tutorId: item.tutorId,
          weekStartDate,
          status: "SUBMITTED",
        },
        data: {
          status: "DRAFT",
          submittedAt: null,
        },
      });
    }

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
