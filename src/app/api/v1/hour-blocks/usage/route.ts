import { HourBlockStatus, HourBlockUsageKind } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const usageSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  hourBlockId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
  createdByUserId: z.string().uuid().optional(),
  kind: z.nativeEnum(HourBlockUsageKind),
  hours: z.number().int().min(0).max(24).default(1),
  feeCents: z.number().int().min(0).optional(),
  notes: z.string().max(2000).optional(),
});

function toUsageDelta(kind: HourBlockUsageKind, hours: number) {
  switch (kind) {
    case HourBlockUsageKind.PURCHASE:
    case HourBlockUsageKind.MANUAL_CREDIT:
      return Math.abs(hours);
    case HourBlockUsageKind.MANUAL_DEBIT:
    case HourBlockUsageKind.TAUGHT_HOUR:
    case HourBlockUsageKind.MISSED_UNEXCUSED:
      return -Math.abs(hours);
    case HourBlockUsageKind.MISSED_EXCUSED:
      return 0;
    default:
      return 0;
  }
}

function consumedIncrement(kind: HourBlockUsageKind, hours: number) {
  switch (kind) {
    case HourBlockUsageKind.TAUGHT_HOUR:
    case HourBlockUsageKind.MISSED_UNEXCUSED:
    case HourBlockUsageKind.MANUAL_DEBIT:
      return Math.abs(hours);
    default:
      return 0;
  }
}

export async function POST(req: Request) {
  try {
    const body = usageSchema.parse(await req.json());

    const block = await prisma.hourBlock.findFirst({
      where: {
        id: body.hourBlockId,
        tenantId: body.tenantId,
        accountId: body.accountId,
      },
      select: {
        id: true,
        purchasedHours: true,
        consumedHours: true,
        hourlyRateCents: true,
        missedExcusedFeeCents: true,
        missedUnexcusedFeeCents: true,
        status: true,
      },
    });

    if (!block) {
      return NextResponse.json({ error: "Hour block not found" }, { status: 404 });
    }

    const hoursDelta = toUsageDelta(body.kind, body.hours);
    const consumeBy = consumedIncrement(body.kind, body.hours);

    if (consumeBy > 0 && block.consumedHours + consumeBy > block.purchasedHours) {
      return NextResponse.json(
        { error: "Insufficient remaining hours in block" },
        { status: 409 },
      );
    }

    const feeCents =
      body.feeCents ??
      (body.kind === HourBlockUsageKind.MISSED_EXCUSED
        ? block.missedExcusedFeeCents
        : body.kind === HourBlockUsageKind.MISSED_UNEXCUSED
          ? block.missedUnexcusedFeeCents
          : 0);

    const nextConsumed = Math.max(0, block.consumedHours + consumeBy);
    const nextStatus =
      nextConsumed >= block.purchasedHours ? HourBlockStatus.EXHAUSTED : HourBlockStatus.ACTIVE;

    const result = await prisma.$transaction(async (tx) => {
      const usage = await tx.hourBlockUsage.create({
        data: {
          tenantId: body.tenantId,
          accountId: body.accountId,
          hourBlockId: body.hourBlockId,
          studentId: body.studentId,
          sessionId: body.sessionId,
          kind: body.kind,
          hoursDelta,
          rateCents: block.hourlyRateCents,
          feeCents,
          notes: body.notes,
          createdByUserId: body.createdByUserId,
        },
      });

      const updatedBlock = await tx.hourBlock.update({
        where: { id: body.hourBlockId },
        data: {
          consumedHours: nextConsumed,
          status: nextStatus,
        },
      });

      return { usage, block: updatedBlock };
    });

    return NextResponse.json(result, { status: 201 });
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
