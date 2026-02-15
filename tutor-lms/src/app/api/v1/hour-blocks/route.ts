import { HourBlockStatus, HourBlockUsageKind } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const createHourBlockSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  agreementId: z.string().uuid().optional(),
  createdByUserId: z.string().uuid().optional(),
  label: z.string().min(1).max(120).optional(),
  purchasedHours: z.number().int().min(1).max(2000),
  hourlyRateCents: z.number().int().min(0),
  missedExcusedFeeCents: z.number().int().min(0).default(0),
  missedUnexcusedFeeCents: z.number().int().min(0).default(0),
  expiresAt: z.coerce.date().optional(),
  notes: z.string().max(2000).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const accountId = url.searchParams.get("accountId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const blocks = await prisma.hourBlock.findMany({
    where: {
      tenantId,
      ...(accountId ? { accountId } : {}),
    },
    include: {
      account: { select: { id: true, name: true } },
      usages: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
    orderBy: { purchasedAt: "desc" },
    take: 200,
  });

  const mapped = blocks.map((block) => ({
    ...block,
    remainingHours: Math.max(0, block.purchasedHours - block.consumedHours),
  }));

  return NextResponse.json({ items: mapped });
}

export async function POST(req: Request) {
  try {
    const body = createHourBlockSchema.parse(await req.json());

    const account = await prisma.account.findFirst({
      where: { id: body.accountId, tenantId: body.tenantId },
      select: { id: true },
    });

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    if (body.agreementId) {
      const agreement = await prisma.serviceAgreement.findFirst({
        where: {
          id: body.agreementId,
          tenantId: body.tenantId,
          accountId: body.accountId,
        },
        select: { id: true },
      });

      if (!agreement) {
        return NextResponse.json({ error: "Agreement not found for account" }, { status: 404 });
      }
    }

    const block = await prisma.$transaction(async (tx) => {
      const created = await tx.hourBlock.create({
        data: {
          tenantId: body.tenantId,
          accountId: body.accountId,
          agreementId: body.agreementId,
          createdByUserId: body.createdByUserId,
          label: body.label,
          purchasedHours: body.purchasedHours,
          consumedHours: 0,
          hourlyRateCents: body.hourlyRateCents,
          missedExcusedFeeCents: body.missedExcusedFeeCents,
          missedUnexcusedFeeCents: body.missedUnexcusedFeeCents,
          expiresAt: body.expiresAt,
          status: HourBlockStatus.ACTIVE,
          notes: body.notes,
        },
      });

      await tx.hourBlockUsage.create({
        data: {
          tenantId: body.tenantId,
          accountId: body.accountId,
          hourBlockId: created.id,
          kind: HourBlockUsageKind.PURCHASE,
          hoursDelta: body.purchasedHours,
          rateCents: body.hourlyRateCents,
          feeCents: 0,
          createdByUserId: body.createdByUserId,
          notes: "Initial purchase",
        },
      });

      return tx.hourBlock.findUnique({
        where: { id: created.id },
        include: {
          account: { select: { id: true, name: true } },
          usages: { orderBy: { createdAt: "desc" }, take: 20 },
        },
      });
    });

    return NextResponse.json(block, { status: 201 });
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
