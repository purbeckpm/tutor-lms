import { SessionModality, WeeklyPlanningRequestStatus, WeeklyPlanningSlotFlexibility } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const patchSlotSchema = z.object({
  id: z.string().uuid(),
  remove: z.boolean().optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  startMinute: z.number().int().min(0).max(1439).nullable().optional(),
  durationHours: z.number().int().min(1).max(4).optional(),
  subject: z.string().min(1).optional(),
  targetLevel: z.number().int().min(1).max(13).nullable().optional(),
  modality: z.nativeEnum(SessionModality).optional(),
  flexibility: z.nativeEnum(WeeklyPlanningSlotFlexibility).optional(),
  requestedTutorId: z.string().uuid().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

const patchWeeklySchema = z.object({
  tenantId: z.string().uuid(),
  notes: z.string().max(3000).nullable().optional(),
  slots: z.array(patchSlotSchema).min(1),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN"]);
  if (auth.denied) return auth.denied;

  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const { id } = await params;

  const item = await prisma.weeklyPlanningRequest.findFirst({
    where: { id, tenantId },
    include: {
      student: { select: { id: true, fullName: true } },
      slots: {
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
      },
    },
  });

  if (!item) {
    return NextResponse.json({ error: "Weekly planning request not found" }, { status: 404 });
  }

  return NextResponse.json(item);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN"]);
  if (auth.denied) return auth.denied;

  try {
    const body = patchWeeklySchema.parse(await req.json());
    const { id } = await params;

    const weekly = await prisma.weeklyPlanningRequest.findFirst({
      where: { id, tenantId: body.tenantId },
      include: {
        slots: { select: { id: true } },
      },
    });

    if (!weekly) {
      return NextResponse.json({ error: "Weekly planning request not found" }, { status: 404 });
    }

    if (
      weekly.status !== WeeklyPlanningRequestStatus.SUBMITTED &&
      weekly.status !== WeeklyPlanningRequestStatus.IN_REVIEW
    ) {
      return NextResponse.json(
        { error: "Only submitted/in-review requests can be edited" },
        { status: 409 },
      );
    }

    const existingIds = new Set(weekly.slots.map((slot) => slot.id));
    const removeCount = body.slots.filter((slot) => slot.remove).length;

    if (weekly.slots.length - removeCount <= 0) {
      return NextResponse.json(
        { error: "At least one slot must remain before finalizing" },
        { status: 400 },
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const slot of body.slots) {
        if (!existingIds.has(slot.id)) {
          throw new Error(`Slot ${slot.id} not found on request`);
        }

        if (slot.remove) {
          await tx.weeklyPlanningRequestSlot.delete({ where: { id: slot.id } });
          continue;
        }

        await tx.weeklyPlanningRequestSlot.update({
          where: { id: slot.id },
          data: {
            weekday: slot.weekday,
            startMinute: slot.startMinute,
            durationHours: slot.durationHours,
            subject: slot.subject,
            targetLevel: slot.targetLevel,
            modality: slot.modality,
            flexibility: slot.flexibility,
            requestedTutorId: slot.requestedTutorId,
            notes: slot.notes,
          },
        });
      }

      const refreshed = await tx.weeklyPlanningRequestSlot.findMany({
        where: { weeklyPlanningRequestId: weekly.id },
        select: { durationHours: true },
      });

      const totalRequestedHours = refreshed.reduce((sum, slot) => sum + slot.durationHours, 0);

      return tx.weeklyPlanningRequest.update({
        where: { id: weekly.id },
        data: {
          notes: body.notes ?? undefined,
          status: WeeklyPlanningRequestStatus.IN_REVIEW,
          totalRequestedHours,
        },
        include: {
          student: { select: { id: true, fullName: true } },
          slots: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] },
        },
      });
    });

    await recordAuditEvent(prisma, {
      tenantId: body.tenantId,
      actorRole: auth.role,
      entityType: "WEEKLY_PLANNING_REQUEST",
      entityId: weekly.id,
      action: "UPDATED",
      summary: "Weekly planning request edited by admin",
      metadata: {
        slotPatchCount: body.slots.length,
        totalRequestedHours: updated.totalRequestedHours,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid payload", issues: error.issues },
        { status: 400 },
      );
    }

    if (error instanceof Error && error.message.includes("not found on request")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    throw error;
  }
}
