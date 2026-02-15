import { InvoiceStatus, PaymentMethod } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { deriveInvoiceStatus } from "@/lib/billing";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const allocationSchema = z.object({
  invoiceId: z.string().uuid(),
  amountCents: z.number().int().positive(),
});

const createPaymentSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  amountCents: z.number().int().positive(),
  method: z.nativeEnum(PaymentMethod),
  receivedAt: z.coerce.date().optional(),
  reference: z.string().optional(),
  notes: z.string().optional(),
  createdByUserId: z.string().uuid().optional(),
  allocations: z.array(allocationSchema).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const accountId = url.searchParams.get("accountId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const payments = await prisma.payment.findMany({
    where: {
      tenantId,
      ...(accountId ? { accountId } : {}),
    },
    include: {
      allocations: {
        include: {
          invoice: {
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
              balanceCents: true,
            },
          },
        },
      },
      account: { select: { id: true, name: true } },
    },
    orderBy: { receivedAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ items: payments });
}

export async function POST(req: Request) {
  try {
    const body = createPaymentSchema.parse(await req.json());

    const account = await prisma.account.findFirst({
      where: {
        id: body.accountId,
        tenantId: body.tenantId,
      },
      select: { id: true },
    });

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const explicitAllocationTotal =
      body.allocations?.reduce((sum, allocation) => sum + allocation.amountCents, 0) ?? 0;

    if (explicitAllocationTotal > body.amountCents) {
      return NextResponse.json(
        { error: "Allocation total cannot exceed payment amount" },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          tenantId: body.tenantId,
          accountId: body.accountId,
          amountCents: body.amountCents,
          method: body.method,
          receivedAt: body.receivedAt ?? new Date(),
          reference: body.reference,
          notes: body.notes,
          createdByUserId: body.createdByUserId,
        },
      });

      let remainingCents = body.amountCents;

      const invoiceMap = new Map<
        string,
        {
          id: string;
          totalCents: number;
          balanceCents: number;
          status: InvoiceStatus;
          dueAt: Date | null;
        }
      >();

      if (body.allocations?.length) {
        const invoices = await tx.invoice.findMany({
          where: {
            id: { in: body.allocations.map((allocation) => allocation.invoiceId) },
            tenantId: body.tenantId,
            accountId: body.accountId,
            status: { not: InvoiceStatus.VOID },
          },
          select: {
            id: true,
            totalCents: true,
            balanceCents: true,
            status: true,
            dueAt: true,
          },
        });

        for (const invoice of invoices) {
          invoiceMap.set(invoice.id, invoice);
        }

        const allocations = body.allocations.map((allocation) => {
          const invoice = invoiceMap.get(allocation.invoiceId);
          if (!invoice) {
            throw new Error(`Invalid invoice allocation: ${allocation.invoiceId}`);
          }

          if (allocation.amountCents > invoice.balanceCents) {
            throw new Error(`Allocation exceeds open balance for invoice ${allocation.invoiceId}`);
          }

          invoice.balanceCents -= allocation.amountCents;
          remainingCents -= allocation.amountCents;

          return {
            tenantId: body.tenantId,
            paymentId: payment.id,
            invoiceId: invoice.id,
            amountCents: allocation.amountCents,
          };
        });

        if (allocations.length) {
          await tx.paymentAllocation.createMany({ data: allocations });
        }
      } else {
        const invoices = await tx.invoice.findMany({
          where: {
            tenantId: body.tenantId,
            accountId: body.accountId,
            balanceCents: { gt: 0 },
            status: { in: [InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE] },
          },
          orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            totalCents: true,
            balanceCents: true,
            status: true,
            dueAt: true,
          },
        });

        const autoAllocations: Array<{ tenantId: string; paymentId: string; invoiceId: string; amountCents: number }> = [];

        for (const invoice of invoices) {
          if (remainingCents <= 0) break;

          const amountToApply = Math.min(remainingCents, invoice.balanceCents);
          if (amountToApply <= 0) continue;

          invoice.balanceCents -= amountToApply;
          remainingCents -= amountToApply;

          invoiceMap.set(invoice.id, invoice);
          autoAllocations.push({
            tenantId: body.tenantId,
            paymentId: payment.id,
            invoiceId: invoice.id,
            amountCents: amountToApply,
          });
        }

        if (autoAllocations.length) {
          await tx.paymentAllocation.createMany({ data: autoAllocations });
        }
      }

      for (const invoice of invoiceMap.values()) {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            balanceCents: invoice.balanceCents,
            status: deriveInvoiceStatus({
              currentStatus: invoice.status,
              totalCents: invoice.totalCents,
              balanceCents: invoice.balanceCents,
              dueAt: invoice.dueAt,
            }),
          },
        });
      }

      const hydratedPayment = await tx.payment.findUnique({
        where: { id: payment.id },
        include: {
          allocations: {
            include: {
              invoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  status: true,
                  balanceCents: true,
                },
              },
            },
          },
        },
      });

      await recordAuditEvent(tx, {
        tenantId: body.tenantId,
        actorUserId: body.createdByUserId,
        entityType: "PAYMENT",
        entityId: payment.id,
        action: "RECORDED",
        summary: "Payment recorded and allocated",
        metadata: {
          accountId: body.accountId,
          amountCents: body.amountCents,
          unappliedCents: remainingCents,
          allocations:
            hydratedPayment?.allocations.map((allocation) => ({
              invoiceId: allocation.invoiceId,
              amountCents: allocation.amountCents,
            })) ?? [],
        },
      });

      return {
        payment: hydratedPayment,
        unappliedCents: remainingCents,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid payload", issues: error.issues },
        { status: 400 },
      );
    }

    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    throw error;
  }
}
