import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const [
    accountCount,
    studentCount,
    tutorCount,
    sessionCount,
    invoiceAgg,
    paymentAgg,
  ] = await Promise.all([
    prisma.account.count({ where: { tenantId } }),
    prisma.student.count({ where: { tenantId } }),
    prisma.tutor.count({ where: { tenantId, isActive: true } }),
    prisma.tutoringSession.count({ where: { tenantId } }),
    prisma.invoice.aggregate({
      where: { tenantId },
      _sum: {
        subtotalCents: true,
        taxCents: true,
        totalCents: true,
        balanceCents: true,
      },
    }),
    prisma.payment.aggregate({
      where: { tenantId },
      _sum: { amountCents: true },
    }),
  ]);

  return NextResponse.json({
    tenantId,
    counts: {
      accounts: accountCount,
      students: studentCount,
      tutors: tutorCount,
      sessions: sessionCount,
    },
    billing: {
      subtotalCents: invoiceAgg._sum.subtotalCents ?? 0,
      taxCents: invoiceAgg._sum.taxCents ?? 0,
      invoicedTotalCents: invoiceAgg._sum.totalCents ?? 0,
      openBalanceCents: invoiceAgg._sum.balanceCents ?? 0,
      collectedCents: paymentAgg._sum.amountCents ?? 0,
    },
  });
}
