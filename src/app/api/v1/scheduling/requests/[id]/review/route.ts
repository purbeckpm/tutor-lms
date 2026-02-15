import {
  SessionRequestStatus,
  SessionStatus,
  type Prisma,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { recordAuditEvent } from "@/lib/audit";
import { checkTutorAvailability } from "@/lib/scheduling";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  tenantId: z.string().uuid(),
  reviewerUserId: z.string().uuid().optional(),
  action: z.enum(["APPROVE", "REJECT", "CANCEL"]),
  tutorId: z.string().uuid().optional(),
  startsAt: z.coerce.date().optional(),
  decisionNotes: z.string().optional(),
  enrollmentId: z.string().uuid().optional(),
});

function isTopOfHour(d: Date) {
  return d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
}

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: RouteParams) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN"]);
  if (auth.denied) return auth.denied;

  try {
    const { id } = await params;
    const body = schema.parse(await req.json());

    const requestRecord = await prisma.sessionRequest.findFirst({
      where: { id, tenantId: body.tenantId },
      include: {
        sessions: { select: { id: true } },
      },
    });

    if (!requestRecord) {
      return NextResponse.json({ error: "Session request not found" }, { status: 404 });
    }

    if (requestRecord.status !== SessionRequestStatus.PENDING_REVIEW) {
      return NextResponse.json(
        { error: `Request is already ${requestRecord.status}` },
        { status: 400 },
      );
    }

    if (body.action === "REJECT") {
      const changed = await prisma.sessionRequest.updateMany({
        where: {
          id: requestRecord.id,
          tenantId: body.tenantId,
          status: SessionRequestStatus.PENDING_REVIEW,
        },
        data: {
          status: SessionRequestStatus.REJECTED,
          decisionNotes: body.decisionNotes,
          resolvedByUserId: body.reviewerUserId,
          resolvedAt: new Date(),
        },
      });

      if (changed.count === 0) {
        return NextResponse.json({ error: "Request was already resolved by another reviewer" }, { status: 409 });
      }

      const rejected = await prisma.sessionRequest.findUnique({ where: { id: requestRecord.id } });
      await recordAuditEvent(prisma, {
        tenantId: body.tenantId,
        actorUserId: body.reviewerUserId,
        actorRole: auth.role,
        entityType: "SESSION_REQUEST",
        entityId: requestRecord.id,
        action: "REJECTED",
        summary: "Session request rejected",
        metadata: { decisionNotes: body.decisionNotes ?? null },
      });
      return NextResponse.json({ request: rejected });
    }

    if (body.action === "CANCEL") {
      const changed = await prisma.sessionRequest.updateMany({
        where: {
          id: requestRecord.id,
          tenantId: body.tenantId,
          status: SessionRequestStatus.PENDING_REVIEW,
        },
        data: {
          status: SessionRequestStatus.CANCELED,
          decisionNotes: body.decisionNotes,
          resolvedByUserId: body.reviewerUserId,
          resolvedAt: new Date(),
        },
      });

      if (changed.count === 0) {
        return NextResponse.json({ error: "Request was already resolved by another reviewer" }, { status: 409 });
      }

      const canceled = await prisma.sessionRequest.findUnique({ where: { id: requestRecord.id } });
      await recordAuditEvent(prisma, {
        tenantId: body.tenantId,
        actorUserId: body.reviewerUserId,
        actorRole: auth.role,
        entityType: "SESSION_REQUEST",
        entityId: requestRecord.id,
        action: "CANCELED",
        summary: "Session request canceled",
        metadata: { decisionNotes: body.decisionNotes ?? null },
      });
      return NextResponse.json({ request: canceled });
    }

    if (!body.tutorId || !body.startsAt) {
      return NextResponse.json(
        { error: "tutorId and startsAt are required to approve" },
        { status: 400 },
      );
    }

    if (!isTopOfHour(body.startsAt)) {
      return NextResponse.json(
        { error: "startsAt must be exactly on the hour" },
        { status: 400 },
      );
    }

    const approvedTutorId = body.tutorId;
    const approvedStartsAt = body.startsAt;

    const tutor = await prisma.tutor.findFirst({
      where: {
        id: approvedTutorId,
        tenantId: body.tenantId,
        isActive: true,
      },
      select: { id: true },
    });

    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    const capability = await prisma.tutorCapability.findFirst({
      where: {
        tenantId: body.tenantId,
        tutorId: approvedTutorId,
        subject: requestRecord.subject,
        modality: requestRecord.modality,
        isActive: true,
      },
      select: { id: true },
    });

    if (!capability) {
      return NextResponse.json(
        {
          error:
            "Tutor does not have matching capability for requested subject/modality",
        },
        { status: 400 },
      );
    }

    const olderPendingForSlot = await prisma.sessionRequest.findFirst({
      where: {
        tenantId: body.tenantId,
        status: SessionRequestStatus.PENDING_REVIEW,
        id: { not: requestRecord.id },
        subject: requestRecord.subject,
        modality: requestRecord.modality,
        preferredStartAt: approvedStartsAt,
        createdAt: { lt: requestRecord.createdAt },
        OR: [{ requestedForTutorId: null }, { requestedForTutorId: approvedTutorId }],
      },
      select: { id: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });

    if (olderPendingForSlot) {
      return NextResponse.json(
        {
          error:
            "An older pending request exists for this hour/tutor. First request gets priority; review that one first.",
          olderRequestId: olderPendingForSlot.id,
        },
        { status: 409 },
      );
    }

    const availability = await checkTutorAvailability({
      tenantId: body.tenantId,
      tutorId: approvedTutorId,
      subject: requestRecord.subject,
      modality: requestRecord.modality,
      startsAt: approvedStartsAt,
      durationHours: requestRecord.durationHours,
      targetLevel: requestRecord.targetLevel ?? undefined,
    });

    if (!availability.available) {
      return NextResponse.json(
        { error: availability.reason ?? "Tutor unavailable at requested time" },
        { status: 409 },
      );
    }

    const enrollmentWhere: Prisma.EnrollmentWhereInput = {
      tenantId: body.tenantId,
      studentId: requestRecord.studentId,
      status: { in: ["ACTIVE", "PAUSED"] },
      modality: requestRecord.modality,
      OR: [{ tutorId: approvedTutorId }, { tutorId: null }],
      ...(body.enrollmentId ? { id: body.enrollmentId } : {}),
    };

    const enrollment = await prisma.enrollment.findFirst({
      where: enrollmentWhere,
      select: { id: true, tutorId: true },
      orderBy: { createdAt: "asc" },
    });

    if (!enrollment) {
      return NextResponse.json(
        {
          error:
            "No active enrollment found for student/tutor/modality. Create or adjust enrollment first.",
        },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingSession = await tx.tutoringSession.findFirst({
        where: {
          tenantId: body.tenantId,
          sessionRequestId: requestRecord.id,
        },
      });

      if (existingSession) {
        const existingRequest = await tx.sessionRequest.findUnique({ where: { id: requestRecord.id } });
        return { session: existingSession, request: existingRequest, reused: true };
      }

      const claimed = await tx.sessionRequest.updateMany({
        where: {
          id: requestRecord.id,
          tenantId: body.tenantId,
          status: SessionRequestStatus.PENDING_REVIEW,
        },
        data: {
          status: SessionRequestStatus.APPROVED,
          assignedTutorId: approvedTutorId,
          decisionNotes: body.decisionNotes,
          resolvedByUserId: body.reviewerUserId,
          resolvedAt: new Date(),
        },
      });

      if (claimed.count === 0) {
        throw new Error("REQUEST_ALREADY_RESOLVED");
      }

      if (!enrollment.tutorId) {
        await tx.enrollment.update({
          where: { id: enrollment.id },
          data: { tutorId: approvedTutorId },
        });

        await recordAuditEvent(tx, {
          tenantId: body.tenantId,
          actorUserId: body.reviewerUserId,
          actorRole: auth.role,
          entityType: "ENROLLMENT",
          entityId: enrollment.id,
          action: "TUTOR_ASSIGNED",
          summary: "Enrollment tutor assigned during session request approval",
          metadata: {
            tutorId: approvedTutorId,
            sessionRequestId: requestRecord.id,
          },
        });
      }

      const session = await tx.tutoringSession.create({
        data: {
          tenantId: body.tenantId,
          enrollmentId: enrollment.id,
          studentId: requestRecord.studentId,
          tutorId: approvedTutorId,
          modality: requestRecord.modality,
          startsAt: approvedStartsAt,
          durationHours: requestRecord.durationHours,
          status: SessionStatus.PLANNED,
          summary: requestRecord.notes,
          createdByUserId: body.reviewerUserId,
          sessionRequestId: requestRecord.id,
        },
      });

      const updatedRequest = await tx.sessionRequest.findUnique({ where: { id: requestRecord.id } });

      await recordAuditEvent(tx, {
        tenantId: body.tenantId,
        actorUserId: body.reviewerUserId,
        actorRole: auth.role,
        entityType: "SESSION_REQUEST",
        entityId: requestRecord.id,
        action: "APPROVED",
        summary: "Session request approved and session booked",
        metadata: {
          tutorId: approvedTutorId,
          startsAt: approvedStartsAt.toISOString(),
          sessionId: session.id,
        },
      });

      return { session, request: updatedRequest, reused: false };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid payload", issues: error.issues },
        { status: 400 },
      );
    }

    if (error instanceof Error && error.message === "REQUEST_ALREADY_RESOLVED") {
      return NextResponse.json(
        { error: "Request was already resolved by another reviewer" },
        { status: 409 },
      );
    }

    throw error;
  }
}
