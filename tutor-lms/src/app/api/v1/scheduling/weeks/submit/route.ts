import { TutorWeekPlanStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { localDateKey } from "@/lib/scheduling";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  tenantId: z.string().uuid(),
  tutorId: z.string().uuid(),
  weekStart: z.string().min(10),
  notes: z.string().max(1000).optional(),
});

function parseDateOnly(value: string) {
  const d = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function dateOnlyFromKey(dateKey: string) {
  return new Date(`${dateKey}T00:00:00Z`);
}

export async function POST(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  try {
    const body = schema.parse(await req.json());
    const parsedWeekStart = parseDateOnly(body.weekStart);

    if (!parsedWeekStart) {
      return NextResponse.json({ error: "Invalid weekStart" }, { status: 400 });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: body.tenantId },
      select: { id: true, timezone: true },
    });

    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: body.tutorId, tenantId: body.tenantId, isActive: true },
      select: { id: true },
    });

    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    const weekStartKey = localDateKey(parsedWeekStart, tenant.timezone);
    const weekStartDate = dateOnlyFromKey(weekStartKey);

    const plan = await prisma.tutorWeekPlan.upsert({
      where: {
        tutorId_weekStartDate: {
          tutorId: body.tutorId,
          weekStartDate,
        },
      },
      update: {
        status: TutorWeekPlanStatus.SUBMITTED,
        submittedAt: new Date(),
        notes: body.notes,
      },
      create: {
        tenantId: body.tenantId,
        tutorId: body.tutorId,
        weekStartDate,
        status: TutorWeekPlanStatus.SUBMITTED,
        submittedAt: new Date(),
        notes: body.notes,
      },
      select: {
        id: true,
        status: true,
        submittedAt: true,
        weekStartDate: true,
      },
    });

    return NextResponse.json({
      ...plan,
      weekStartDate: plan.weekStartDate.toISOString(),
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Invalid payload", issues: error.issues }, { status: 400 });
    }

    throw error;
  }
}
