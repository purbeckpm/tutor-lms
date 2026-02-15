import { SessionModality, SessionRequestSource, SessionRequestStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const createRequestSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  studentId: z.string().uuid(),
  requestedByUserId: z.string().uuid().optional(),
  requestedForTutorId: z.string().uuid().optional(),
  subject: z.string().min(1),
  targetLevel: z.number().int().min(1).max(13).optional(),
  modality: z.nativeEnum(SessionModality),
  preferredStartAt: z.coerce.date().optional(),
  windowStartAt: z.coerce.date().optional(),
  windowEndAt: z.coerce.date().optional(),
  durationHours: z.number().int().min(1).max(4).default(1),
  source: z.nativeEnum(SessionRequestSource).default(SessionRequestSource.PARENT),
  notes: z.string().optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const status = url.searchParams.get("status");
  const studentId = url.searchParams.get("studentId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const statusFilter = status && Object.values(SessionRequestStatus).includes(status as SessionRequestStatus)
    ? (status as SessionRequestStatus)
    : undefined;

  const items = await prisma.sessionRequest.findMany({
    where: {
      tenantId,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(studentId ? { studentId } : {}),
    },
    include: {
      student: { select: { id: true, fullName: true } },
      account: { select: { id: true, name: true } },
      requestedForTutor: {
        include: {
          user: { select: { firstName: true, lastName: true } },
        },
      },
      assignedTutor: {
        include: {
          user: { select: { firstName: true, lastName: true } },
        },
      },
      sessions: {
        select: { id: true, startsAt: true, status: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  try {
    const body = createRequestSchema.parse(await req.json());

    if (body.windowStartAt && body.windowEndAt && body.windowEndAt < body.windowStartAt) {
      return NextResponse.json(
        { error: "windowEndAt must be >= windowStartAt" },
        { status: 400 },
      );
    }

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

    if (body.requestedForTutorId) {
      const tutor = await prisma.tutor.findFirst({
        where: {
          id: body.requestedForTutorId,
          tenantId: body.tenantId,
          isActive: true,
        },
        select: { id: true },
      });

      if (!tutor) {
        return NextResponse.json(
          { error: "Requested tutor not found" },
          { status: 404 },
        );
      }
    }

    const item = await prisma.sessionRequest.create({
      data: {
        tenantId: body.tenantId,
        accountId: body.accountId,
        studentId: body.studentId,
        requestedByUserId: body.requestedByUserId,
        requestedForTutorId: body.requestedForTutorId,
        subject: body.subject,
        targetLevel: body.targetLevel,
        modality: body.modality,
        preferredStartAt: body.preferredStartAt,
        windowStartAt: body.windowStartAt,
        windowEndAt: body.windowEndAt,
        durationHours: body.durationHours,
        source: body.source,
        notes: body.notes,
        status: SessionRequestStatus.PENDING_REVIEW,
      },
      include: {
        student: { select: { id: true, fullName: true } },
        account: { select: { id: true, name: true } },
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
