import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const createStudentSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  fullName: z.string().min(1),
  gradeLevel: z.string().min(1).optional(),
  goals: z.string().min(1).optional(),
  subjects: z.array(z.string().min(1)).default([]),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const accountId = url.searchParams.get("accountId");

  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const students = await prisma.student.findMany({
    where: {
      tenantId,
      ...(accountId ? { accountId } : {}),
    },
    include: {
      subjects: true,
      account: {
        select: { id: true, name: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({
    items: students.map((student) => ({
      ...student,
      subjects: student.subjects.map((s) => s.subject),
    })),
  });
}

export async function POST(req: Request) {
  try {
    const body = createStudentSchema.parse(await req.json());

    const account = await prisma.account.findFirst({
      where: { id: body.accountId, tenantId: body.tenantId },
      select: { id: true },
    });

    if (!account) {
      return NextResponse.json(
        { error: "Account not found for tenant" },
        { status: 404 },
      );
    }

    const subjectSet = [...new Set(body.subjects.map((s) => s.trim()).filter(Boolean))];

    const student = await prisma.student.create({
      data: {
        tenantId: body.tenantId,
        accountId: body.accountId,
        fullName: body.fullName,
        gradeLevel: body.gradeLevel,
        goals: body.goals,
        subjects: {
          createMany: {
            data: subjectSet.map((subject) => ({ subject })),
          },
        },
      },
      include: {
        subjects: true,
      },
    });

    return NextResponse.json(
      {
        ...student,
        subjects: student.subjects.map((s) => s.subject),
      },
      { status: 201 },
    );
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
