import { InvoiceLineKind, InvoiceStatus, SessionStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const generateInvoiceSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  invoiceNumber: z.string().min(1).optional(),
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date().optional(),
  dueAt: z.coerce.date().optional(),
  notes: z.string().optional(),
  createdByUserId: z.string().uuid().optional(),
});

function autoInvoiceNumber() {
  const now = new Date();
  const parts = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
    String(now.getUTCHours()).padStart(2, "0"),
    String(now.getUTCMinutes()).padStart(2, "0"),
    String(now.getUTCSeconds()).padStart(2, "0"),
  ];

  return `INV-${parts.join("")}`;
}

export async function POST(req: Request) {
  try {
    const body = generateInvoiceSchema.parse(await req.json());

    if (body.periodStart && body.periodEnd && body.periodEnd < body.periodStart) {
      return NextResponse.json(
        { error: "periodEnd must be >= periodStart" },
        { status: 400 },
      );
    }

    const account = await prisma.account.findFirst({
      where: { id: body.accountId, tenantId: body.tenantId },
      select: { id: true, name: true },
    });

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const sessions = await prisma.tutoringSession.findMany({
      where: {
        tenantId: body.tenantId,
        status: SessionStatus.COMPLETED,
        student: {
          accountId: body.accountId,
        },
        ...(body.periodStart || body.periodEnd
          ? {
              startsAt: {
                ...(body.periodStart ? { gte: body.periodStart } : {}),
                ...(body.periodEnd ? { lte: body.periodEnd } : {}),
              },
            }
          : {}),
        invoiceLines: {
          none: {},
        },
      },
      include: {
        student: {
          select: { id: true, fullName: true },
        },
        enrollment: {
          include: {
            agreement: {
              select: { id: true, hourlyRateCents: true },
            },
          },
        },
      },
      orderBy: { startsAt: "asc" },
    });

    if (!sessions.length) {
      return NextResponse.json(
        { error: "No uninvoiced completed sessions found for account" },
        { status: 400 },
      );
    }

    const dueAt = body.dueAt ?? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const invoiceNumber = body.invoiceNumber ?? autoInvoiceNumber();

    try {
      const created = await prisma.$transaction(async (tx) => {
        const taxConfig = await tx.tenantTaxConfig.findUnique({
          where: { tenantId: body.tenantId },
          select: {
            defaultSalesTaxBps: true,
            tutoringServicesTaxable: true,
            stateCode: true,
            regionName: true,
          },
        });

        const taxRateBps = taxConfig?.defaultSalesTaxBps ?? 0;
        const tutoringServicesTaxable = taxConfig?.tutoringServicesTaxable ?? false;
        const taxJurisdiction = taxConfig
          ? [taxConfig.regionName, taxConfig.stateCode].filter(Boolean).join(", ")
          : undefined;

        const invoice = await tx.invoice.create({
          data: {
            tenantId: body.tenantId,
            accountId: body.accountId,
            invoiceNumber,
            status: InvoiceStatus.ISSUED,
            issuedAt: new Date(),
            dueAt,
            periodStart: body.periodStart,
            periodEnd: body.periodEnd,
            notes: body.notes,
            createdByUserId: body.createdByUserId,
            taxRateBps,
            taxJurisdiction,
          },
        });

        const lineItems = sessions.map((session, index) => {
          const unitRateCents = session.enrollment.agreement.hourlyRateCents;
          const quantityHours = session.durationHours;
          const lineTotalCents = unitRateCents * quantityHours;

          return {
            tenantId: body.tenantId,
            invoiceId: invoice.id,
            kind: InvoiceLineKind.SESSION,
            description: `${session.student.fullName} - ${session.startsAt.toISOString()} (${quantityHours}h)` ,
            sessionId: session.id,
            agreementId: session.enrollment.agreement.id,
            quantityHours,
            unitRateCents,
            lineTotalCents,
            isTaxable: tutoringServicesTaxable,
            sortOrder: index,
          };
        });

        await tx.invoiceLine.createMany({ data: lineItems });

        const subtotalCents = lineItems.reduce((sum, line) => sum + line.lineTotalCents, 0);
        const taxableSubtotalCents = lineItems
          .filter((line) => line.isTaxable)
          .reduce((sum, line) => sum + line.lineTotalCents, 0);
        const taxCents = Math.round((taxableSubtotalCents * taxRateBps) / 10000);
        const totalCents = subtotalCents + taxCents;

        const finalized = await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            subtotalCents,
            taxCents,
            totalCents,
            balanceCents: totalCents,
          },
          include: {
            lines: { orderBy: { sortOrder: "asc" } },
            account: { select: { id: true, name: true } },
          },
        });

        await recordAuditEvent(tx, {
          tenantId: body.tenantId,
          actorUserId: body.createdByUserId,
          entityType: "INVOICE",
          entityId: invoice.id,
          action: "GENERATED",
          summary: "Invoice generated from completed uninvoiced sessions",
          metadata: {
            accountId: body.accountId,
            billedSessionCount: sessions.length,
            totalCents,
            dueAt: dueAt.toISOString(),
          },
        });

        return finalized;
      });

      return NextResponse.json(
        {
          invoice: created,
          billedSessionCount: sessions.length,
        },
        { status: 201 },
      );
    } catch (error) {
      const maybePrismaError = error as { code?: string };

      if (maybePrismaError?.code === "P2002") {
        return NextResponse.json(
          { error: "invoiceNumber already exists for tenant" },
          { status: 409 },
        );
      }

      throw error;
    }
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
