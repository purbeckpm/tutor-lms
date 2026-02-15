import {
  SessionModality,
  WeeklyPlanningRequestSource,
  WeeklyPlanningRequestStatus,
  WeeklyPlanningSlotFlexibility,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

const slotSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1439).optional(),
  durationHours: z.number().int().min(1).max(4).default(1),
  subject: z.string().min(1),
  targetLevel: z.number().int().min(1).max(13).optional(),
  modality: z.nativeEnum(SessionModality),
  flexibility: z
    .nativeEnum(WeeklyPlanningSlotFlexibility)
    .default(WeeklyPlanningSlotFlexibility.PREFERRED_HOUR),
  requestedTutorId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional(),
});

const createWeeklyRequestSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  studentId: z.string().uuid(),
  requestedByUserId: z.string().uuid().optional(),
  preferredTutorId: z.string().uuid().optional(),
  weekStartDate: z.coerce.date(),
  submitByAt: z.coerce.date().optional(),
  source: z
    .nativeEnum(WeeklyPlanningRequestSource)
    .default(WeeklyPlanningRequestSource.PARENT),
  notes: z.string().max(3000).optional(),
  slots: z.array(slotSchema).min(1).max(40),
});

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export async function GET(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "PARENT"]);
  if (auth.denied) return auth.denied;

  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const accountId = url.searchParams.get("accountId");
  const status = url.searchParams.get("status");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const statusFilter =
    status && Object.values(WeeklyPlanningRequestStatus).includes(status as WeeklyPlanningRequestStatus)
      ? (status as WeeklyPlanningRequestStatus)
      : undefined;

  const items = await prisma.weeklyPlanningRequest.findMany({
    where: {
      tenantId,
      ...(accountId ? { accountId } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    include: {
      student: { select: { id: true, fullName: true } },
      account: { select: { id: true, name: true } },
      preferredTutor: {
        include: { user: { select: { firstName: true, lastName: true } } },
      },
      slots: {
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
      },
    },
    orderBy: [{ weekStartDate: "desc" }, { createdAt: "desc" }],
    take: 300,
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "PARENT"]);
  if (auth.denied) return auth.denied;

  try {
    const body = createWeeklyRequestSchema.parse(await req.json());

    if (auth.role === "PARENT" && body.source !== WeeklyPlanningRequestSource.PARENT) {
      return NextResponse.json({ error: "Parents can only submit parent-sourced requests" }, { status: 403 });
    }

    if (auth.role === "ADMIN" && body.source === WeeklyPlanningRequestSource.OWNER) {
      return NextResponse.json({ error: "Admins cannot submit owner-sourced requests" }, { status: 403 });
    }

    const weekStartDate = startOfUtcDay(body.weekStartDate);

    const student = await prisma.student.findFirst({
      where: {
        id: body.studentId,
        accountId: body.accountId,
        tenantId: body.tenantId,
      },
      select: { id: true },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found for account" }, { status: 404 });
    }

    const activeBlocks = await prisma.hourBlock.findMany({
      where: {
        tenantId: body.tenantId,
        accountId: body.accountId,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gte: weekStartDate } }],
      },
      orderBy: { purchasedAt: "asc" },
      select: { purchasedHours: true, consumedHours: true },
    });

    const remainingHours = activeBlocks.reduce(
      (sum, block) => sum + Math.max(0, block.purchasedHours - block.consumedHours),
      0,
    );

    const totalRequestedHours = body.slots.reduce((sum, slot) => sum + slot.durationHours, 0);

    if (remainingHours < totalRequestedHours) {
      return NextResponse.json(
        {
          error: "Insufficient prepaid hours. Purchase a block before scheduling this request.",
          remainingHours,
          requestedHours: totalRequestedHours,
        },
        { status: 409 },
      );
    }

    const created = await prisma.weeklyPlanningRequest.create({
      data: {
        tenantId: body.tenantId,
        accountId: body.accountId,
        studentId: body.studentId,
        requestedByUserId: body.requestedByUserId,
        preferredTutorId: body.preferredTutorId,
        weekStartDate,
        submitByAt: body.submitByAt,
        source: body.source,
        status: WeeklyPlanningRequestStatus.SUBMITTED,
        totalRequestedHours,
        notes: body.notes,
        slots: {
          create: body.slots.map((slot) => ({
            tenantId: body.tenantId,
            weekday: slot.weekday,
            startMinute: slot.startMinute,
            durationHours: slot.durationHours,
            subject: slot.subject,
            targetLevel: slot.targetLevel,
            modality: slot.modality,
            flexibility: slot.flexibility,
            requestedTutorId: slot.requestedTutorId,
            notes: slot.notes,
          })),
        },
      },
      include: {
        student: { select: { id: true, fullName: true } },
        account: { select: { id: true, name: true } },
        slots: {
          orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
        },
      },
    });

    return NextResponse.json(created, { status: 201 });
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
