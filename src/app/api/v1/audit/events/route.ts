import { NextResponse } from "next/server";

import { requireDemoRole } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN"]);
  if (auth.denied) return auth.denied;

  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const entityType = url.searchParams.get("entityType");
  const entityId = url.searchParams.get("entityId");
  const limitRaw = url.searchParams.get("limit");
  const limit = Math.min(Math.max(Number(limitRaw ?? 100), 1), 300);

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const items = await prisma.auditEvent.findMany({
    where: {
      tenantId,
      ...(entityType ? { entityType } : {}),
      ...(entityId ? { entityId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return NextResponse.json({ items });
}
