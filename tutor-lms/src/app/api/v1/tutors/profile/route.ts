import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { requireDemoRole } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  tenantId: z.string().uuid(),
  tutorId: z.string().uuid(),
  firstName: z.string().min(1).max(120).optional(),
  lastName: z.string().min(1).max(120).optional(),
  timezone: z.string().min(2).max(100).nullable().optional(),
  education: z.string().max(2000).nullable().optional(),
  photoUrl: z.string().url().max(2000).nullable().optional(),
  bio: z.string().max(2000).nullable().optional(),
  offersOnline: z.boolean().optional(),
  offersInPerson: z.boolean().optional(),
  areaServed: z.string().max(500).nullable().optional(),
});

export async function GET(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const tutorId = url.searchParams.get("tutorId");

  if (!tenantId || !tutorId) {
    return NextResponse.json({ error: "tenantId and tutorId are required" }, { status: 400 });
  }

  const tutor = await prisma.tutor.findFirst({
    where: { id: tutorId, tenantId },
    include: {
      user: { select: { firstName: true, lastName: true, timezone: true } },
      capabilities: {
        where: { isActive: true },
        orderBy: [{ subject: "asc" }, { modality: "asc" }],
      },
    },
  });

  if (!tutor) {
    return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
  }

  return NextResponse.json(tutor);
}

export async function PATCH(req: Request) {
  const auth = requireDemoRole(req, ["OWNER", "ADMIN", "TUTOR"]);
  if (auth.denied) return auth.denied;

  try {
    const body = patchSchema.parse(await req.json());

    if (body.offersOnline === false && body.offersInPerson === false) {
      return NextResponse.json(
        { error: "Tutor must offer at least one modality (online or in-person)." },
        { status: 400 },
      );
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: body.tutorId, tenantId: body.tenantId },
      select: { id: true, userId: true },
    });

    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: tutor.userId },
        data: {
          firstName: body.firstName,
          lastName: body.lastName,
          timezone: body.timezone === null ? null : body.timezone,
        },
      });

      return tx.tutor.update({
        where: { id: tutor.id },
        data: {
          education: body.education === null ? null : body.education,
          photoUrl: body.photoUrl === null ? null : body.photoUrl,
          bio: body.bio === null ? null : body.bio,
          offersOnline: body.offersOnline,
          offersInPerson: body.offersInPerson,
          areaServed: body.areaServed === null ? null : body.areaServed,
        },
        include: {
          user: { select: { firstName: true, lastName: true, timezone: true } },
          capabilities: {
            where: { isActive: true },
            orderBy: [{ subject: "asc" }, { modality: "asc" }],
          },
        },
      });
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Invalid payload", issues: error.issues }, { status: 400 });
    }
    throw error;
  }
}
