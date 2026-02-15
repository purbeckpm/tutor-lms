import { SessionModality } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const subjectInputSchema = z.union([
  z.string().min(1),
  z.object({
    subject: z.string().min(1),
    targetLevel: z.number().int().min(1).max(13).optional(),
    preferredModality: z.nativeEnum(SessionModality).optional(),
    notes: z.string().optional(),
  }),
]);

const createStudentSchema = z.object({
  tenantId: z.string().uuid(),
  accountId: z.string().uuid(),
  fullName: z.string().min(1),
  gradeLevel: z.string().min(1).optional(),
  goals: z.string().min(1).optional(),
  subjects: z.array(subjectInputSchema).default([]),
  preferredTutorIds: z.array(z.string().uuid()).default([]),
});

function normalizeSubjects(inputs: z.infer<typeof subjectInputSchema>[]) {
  const map = new Map<
    string,
    {
      subject: string;
      targetLevel?: number;
      preferredModality?: SessionModality;
      notes?: string;
    }
  >();

  for (const item of inputs) {
    if (typeof item === "string") {
      const subject = item.trim();
      if (!subject) continue;
      if (!map.has(subject)) map.set(subject, { subject });
      continue;
    }

    const subject = item.subject.trim();
    if (!subject) continue;
    if (!map.has(subject)) {
      map.set(subject, {
        subject,
        targetLevel: item.targetLevel,
        preferredModality: item.preferredModality,
        notes: item.notes,
      });
    }
  }

  return [...map.values()];
}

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
      preferredTutors: {
        include: {
          tutor: {
            include: {
              user: {
                select: { firstName: true, lastName: true },
              },
            },
          },
        },
        orderBy: { rank: "asc" },
      },
      account: {
        select: { id: true, name: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({
    items: students.map((student) => ({
      ...student,
      subjects: student.subjects,
      preferredTutors: student.preferredTutors.map((pref) => ({
        rank: pref.rank,
        subject: pref.subject,
        tutorId: pref.tutorId,
        tutorName: `${pref.tutor.user.firstName} ${pref.tutor.user.lastName}`,
      })),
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

    const tutors = body.preferredTutorIds.length
      ? await prisma.tutor.findMany({
          where: {
            tenantId: body.tenantId,
            id: { in: body.preferredTutorIds },
            isActive: true,
          },
          select: { id: true },
        })
      : [];

    if (body.preferredTutorIds.length && tutors.length !== body.preferredTutorIds.length) {
      return NextResponse.json(
        { error: "One or more preferredTutorIds are invalid for tenant" },
        { status: 400 },
      );
    }

    const subjectNeeds = normalizeSubjects(body.subjects);

    const student = await prisma.student.create({
      data: {
        tenantId: body.tenantId,
        accountId: body.accountId,
        fullName: body.fullName,
        gradeLevel: body.gradeLevel,
        goals: body.goals,
        subjects: {
          createMany: {
            data: subjectNeeds.map((subjectNeed) => ({
              subject: subjectNeed.subject,
              targetLevel: subjectNeed.targetLevel,
              preferredModality: subjectNeed.preferredModality,
              notes: subjectNeed.notes,
            })),
          },
        },
        preferredTutors: {
          createMany: {
            data: body.preferredTutorIds.map((tutorId, index) => ({
              tenantId: body.tenantId,
              tutorId,
              rank: index + 1,
              subject: "ANY",
            })),
          },
        },
      },
      include: {
        subjects: true,
        preferredTutors: {
          include: {
            tutor: {
              include: {
                user: {
                  select: { firstName: true, lastName: true },
                },
              },
            },
          },
          orderBy: { rank: "asc" },
        },
      },
    });

    return NextResponse.json(
      {
        ...student,
        subjects: student.subjects,
        preferredTutors: student.preferredTutors.map((pref) => ({
          rank: pref.rank,
          subject: pref.subject,
          tutorId: pref.tutorId,
          tutorName: `${pref.tutor.user.firstName} ${pref.tutor.user.lastName}`,
        })),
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
