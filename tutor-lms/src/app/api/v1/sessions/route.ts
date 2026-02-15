import { SessionModality, SessionStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const createSessionSchema = z.object({
  tenantId: z.string().uuid(),
  enrollmentId: z.string().uuid(),
  studentId: z.string().uuid(),
  tutorId: z.string().uuid(),
  startsAt: z.coerce.date(),
  durationHours: z.number().int().min(1).max(12).default(1),
  modality: z.nativeEnum(SessionModality).optional(),
  status: z.nativeEnum(SessionStatus).default(SessionStatus.PLANNED),
  summary: z.string().optional(),
  internalNotes: z.string().optional(),
  createdByUserId: z.string().uuid().optional(),
});

function isTopOfHour(d: Date) {
  return d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const tutorId = url.searchParams.get("tutorId");
  const studentId = url.searchParams.get("studentId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const sessions = await prisma.tutoringSession.findMany({
    where: {
      tenantId,
      ...(tutorId ? { tutorId } : {}),
      ...(studentId ? { studentId } : {}),
    },
    include: {
      student: { select: { id: true, fullName: true } },
      tutor: {
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
      },
      enrollment: {
        select: { id: true, agreementId: true, modality: true },
      },
    },
    orderBy: { startsAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ items: sessions });
}

export async function POST(req: Request) {
  try {
    const body = createSessionSchema.parse(await req.json());

    if (!isTopOfHour(body.startsAt)) {
      return NextResponse.json(
        { error: "startsAt must be exactly on the hour" },
        { status: 400 },
      );
    }

    const enrollment = await prisma.enrollment.findFirst({
      where: {
        id: body.enrollmentId,
        tenantId: body.tenantId,
      },
      select: {
        id: true,
        studentId: true,
        tutorId: true,
        modality: true,
      },
    });

    if (!enrollment) {
      return NextResponse.json({ error: "Enrollment not found" }, { status: 404 });
    }

    if (enrollment.studentId !== body.studentId) {
      return NextResponse.json(
        { error: "studentId does not match enrollment" },
        { status: 400 },
      );
    }

    if (enrollment.tutorId && enrollment.tutorId !== body.tutorId) {
      return NextResponse.json(
        { error: "tutorId does not match enrollment" },
        { status: 400 },
      );
    }

    if (body.modality && body.modality !== enrollment.modality) {
      return NextResponse.json(
        { error: "Session modality must match enrollment modality" },
        { status: 400 },
      );
    }

    const conflict = await prisma.tutoringSession.findFirst({
      where: {
        tenantId: body.tenantId,
        tutorId: body.tutorId,
        startsAt: body.startsAt,
        status: { in: [SessionStatus.PLANNED, SessionStatus.COMPLETED] },
      },
      select: { id: true },
    });

    if (conflict) {
      return NextResponse.json(
        { error: "Tutor already has a planned/completed session at this hour" },
        { status: 409 },
      );
    }

    const session = await prisma.tutoringSession.create({
      data: {
        tenantId: body.tenantId,
        enrollmentId: body.enrollmentId,
        studentId: body.studentId,
        tutorId: body.tutorId,
        startsAt: body.startsAt,
        durationHours: body.durationHours,
        modality: body.modality ?? enrollment.modality,
        status: body.status,
        summary: body.summary,
        internalNotes: body.internalNotes,
        createdByUserId: body.createdByUserId,
      },
    });

    return NextResponse.json(session, { status: 201 });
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
