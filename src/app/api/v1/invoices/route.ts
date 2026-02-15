import { InvoiceStatus } from "@prisma/client";
import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const accountId = url.searchParams.get("accountId");
  const status = url.searchParams.get("status");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const statusFilter = status && Object.values(InvoiceStatus).includes(status as InvoiceStatus)
    ? (status as InvoiceStatus)
    : undefined;

  const invoices = await prisma.invoice.findMany({
    where: {
      tenantId,
      ...(accountId ? { accountId } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    include: {
      account: { select: { id: true, name: true } },
      lines: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ items: invoices });
}
