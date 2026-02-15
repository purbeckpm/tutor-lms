import { RoleType } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  tenantId: z.string().uuid(),
  userId: z.string().uuid(),
  timezone: z.string().min(1).max(100),
});

function isValidTimeZone(value: string) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const owner = await prisma.userRole.findFirst({
    where: {
      tenantId,
      role: RoleType.OWNER,
      user: { status: "ACTIVE" },
    },
    include: {
      user: {
        select: { id: true, firstName: true, lastName: true, timezone: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!owner) {
    return NextResponse.json({ error: "Owner not found" }, { status: 404 });
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { timezone: true },
  });

  return NextResponse.json({
    userId: owner.user.id,
    name: `${owner.user.firstName} ${owner.user.lastName}`,
    timezone: owner.user.timezone ?? tenant?.timezone ?? "America/Los_Angeles",
    tenantDefaultTimezone: tenant?.timezone,
  });
}

export async function PATCH(req: Request) {
  try {
    const body = updateSchema.parse(await req.json());

    if (!isValidTimeZone(body.timezone)) {
      return NextResponse.json({ error: "Invalid IANA timezone" }, { status: 400 });
    }

    const ownerRole = await prisma.userRole.findFirst({
      where: {
        tenantId: body.tenantId,
        userId: body.userId,
        role: RoleType.OWNER,
      },
      select: { id: true },
    });

    if (!ownerRole) {
      return NextResponse.json(
        { error: "User is not an owner for this tenant" },
        { status: 403 },
      );
    }

    const updated = await prisma.user.update({
      where: { id: body.userId },
      data: { timezone: body.timezone },
      select: { id: true, firstName: true, lastName: true, timezone: true },
    });

    return NextResponse.json(updated);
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
