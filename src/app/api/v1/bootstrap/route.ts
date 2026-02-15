import bcrypt from "bcryptjs";
import {
  AgreementStatus,
  AvailabilityExceptionKind,
  RoleType,
  SessionModality,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

const subjectInputSchema = z.union([
  z.string().min(1),
  z.object({
    subject: z.string().min(1),
    targetLevel: z.number().int().min(1).max(13).optional(),
    preferredModality: z.nativeEnum(SessionModality).optional(),
  }),
]);

const tutorCapabilitySchema = z.object({
  subject: z.string().min(1),
  modality: z.nativeEnum(SessionModality),
  minGradeLevel: z.number().int().min(1).max(13).optional(),
  maxGradeLevel: z.number().int().min(1).max(13).optional(),
});

const tutorWeeklyAvailabilitySchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  modality: z.nativeEnum(SessionModality),
  subject: z.string().min(1).default("ANY"),
  minGradeLevel: z.number().int().min(1).max(13).optional(),
  maxGradeLevel: z.number().int().min(1).max(13).optional(),
});

const tutorAvailabilityExceptionSchema = z.object({
  exceptionDate: z.coerce.date(),
  kind: z.nativeEnum(AvailabilityExceptionKind),
  startMinute: z.number().int().min(0).max(1439).optional(),
  endMinute: z.number().int().min(1).max(1440).optional(),
  modality: z.nativeEnum(SessionModality).optional(),
  subject: z.string().min(1).optional(),
  minGradeLevel: z.number().int().min(1).max(13).optional(),
  maxGradeLevel: z.number().int().min(1).max(13).optional(),
  notes: z.string().optional(),
});

const bootstrapSchema = z.object({
  tenantName: z.string().min(2),
  admin: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    firstName: z.string().min(1),
    lastName: z.string().min(1),
  }),
  account: z.object({
    name: z.string().min(2),
    email: z.string().email().optional(),
    phone: z.string().optional(),
  }),
  parent: z
    .object({
      email: z.string().email(),
      password: z.string().min(8),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
    })
    .optional(),
  tutor: z
    .object({
      email: z.string().email(),
      password: z.string().min(8),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      hourlyPayRateCents: z.number().int().nonnegative().optional(),
      capabilities: z.array(tutorCapabilitySchema).optional(),
      weeklyAvailability: z.array(tutorWeeklyAvailabilitySchema).optional(),
      availabilityExceptions: z.array(tutorAvailabilityExceptionSchema).optional(),
    })
    .optional(),
  student: z.object({
    fullName: z.string().min(1),
    gradeLevel: z.string().optional(),
    subjects: z.array(subjectInputSchema).default([]),
  }),
  service: z.object({
    serviceCode: z.string().min(1).default("TUTORING_1ON1"),
    name: z.string().min(1).default("1:1 Tutoring"),
    hourlyRateCents: z.number().int().nonnegative(),
  }),
  taxConfig: z
    .object({
      defaultSalesTaxBps: z.number().int().min(0).max(2000).default(0),
      tutoringServicesTaxable: z.boolean().default(false),
      materialsTaxable: z.boolean().default(true),
      regionName: z.string().optional(),
    })
    .optional(),
});

function normalizeSubjects(inputs: z.infer<typeof subjectInputSchema>[]) {
  const map = new Map<
    string,
    { subject: string; targetLevel?: number; preferredModality?: SessionModality }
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
      });
    }
  }

  return [...map.values()];
}

export async function POST(req: Request) {
  try {
    const body = bootstrapSchema.parse(await req.json());

    const existingAdmin = await prisma.user.findFirst({
      where: { email: body.admin.email },
      select: { id: true },
    });

    if (existingAdmin) {
      return NextResponse.json(
        { error: "Admin email already exists" },
        { status: 409 },
      );
    }

    const [adminHash, parentHash, tutorHash] = await Promise.all([
      bcrypt.hash(body.admin.password, 10),
      body.parent ? bcrypt.hash(body.parent.password, 10) : Promise.resolve(null),
      body.tutor ? bcrypt.hash(body.tutor.password, 10) : Promise.resolve(null),
    ]);

    const subjectNeeds = normalizeSubjects(body.student.subjects);

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: body.tenantName },
      });

      await tx.tenantTaxConfig.create({
        data: {
          tenantId: tenant.id,
          stateCode: "CA",
          regionName: body.taxConfig?.regionName,
          defaultSalesTaxBps: body.taxConfig?.defaultSalesTaxBps ?? 0,
          tutoringServicesTaxable: body.taxConfig?.tutoringServicesTaxable ?? false,
          materialsTaxable: body.taxConfig?.materialsTaxable ?? true,
        },
      });

      const admin = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: body.admin.email,
          passwordHash: adminHash,
          firstName: body.admin.firstName,
          lastName: body.admin.lastName,
          status: "ACTIVE",
        },
      });

      await tx.userRole.createMany({
        data: [
          { tenantId: tenant.id, userId: admin.id, role: RoleType.OWNER },
          { tenantId: tenant.id, userId: admin.id, role: RoleType.ADMIN },
        ],
      });

      const account = await tx.account.create({
        data: {
          tenantId: tenant.id,
          name: body.account.name,
          primaryEmail: body.account.email,
          primaryPhone: body.account.phone,
          status: "ACTIVE",
        },
      });

      let parentUserId: string | null = null;

      if (body.parent && parentHash) {
        const parent = await tx.user.create({
          data: {
            tenantId: tenant.id,
            email: body.parent.email,
            passwordHash: parentHash,
            firstName: body.parent.firstName,
            lastName: body.parent.lastName,
            status: "ACTIVE",
          },
        });

        parentUserId = parent.id;

        await tx.userRole.create({
          data: {
            tenantId: tenant.id,
            userId: parent.id,
            role: RoleType.PARENT,
          },
        });

        await tx.accountUser.create({
          data: {
            tenantId: tenant.id,
            accountId: account.id,
            userId: parent.id,
            role: "BILLING_CONTACT",
            isPrimary: true,
          },
        });
      }

      let tutorId: string | null = null;

      if (body.tutor && tutorHash) {
        const tutorUser = await tx.user.create({
          data: {
            tenantId: tenant.id,
            email: body.tutor.email,
            passwordHash: tutorHash,
            firstName: body.tutor.firstName,
            lastName: body.tutor.lastName,
            status: "ACTIVE",
          },
        });

        await tx.userRole.create({
          data: {
            tenantId: tenant.id,
            userId: tutorUser.id,
            role: RoleType.TUTOR,
          },
        });

        const tutor = await tx.tutor.create({
          data: {
            tenantId: tenant.id,
            userId: tutorUser.id,
            hourlyPayRateCents: body.tutor.hourlyPayRateCents,
            isActive: true,
          },
        });

        tutorId = tutor.id;

        const capabilities = body.tutor.capabilities?.length
          ? body.tutor.capabilities
          : subjectNeeds.map((s) => ({
              subject: s.subject,
              modality: s.preferredModality ?? SessionModality.ONLINE,
              minGradeLevel: undefined,
              maxGradeLevel: undefined,
            }));

        if (capabilities.length) {
          await tx.tutorCapability.createMany({
            data: capabilities.map((capability) => ({
              tenantId: tenant.id,
              tutorId: tutor.id,
              subject: capability.subject,
              modality: capability.modality,
              minGradeLevel: capability.minGradeLevel,
              maxGradeLevel: capability.maxGradeLevel,
            })),
          });
        }

        const weeklyAvailability = body.tutor.weeklyAvailability?.length
          ? body.tutor.weeklyAvailability
          : [1, 2, 3, 4, 5].map((weekday) => ({
              weekday,
              startMinute: 9 * 60,
              endMinute: 17 * 60,
              modality: SessionModality.ONLINE,
              subject: "ANY",
              minGradeLevel: undefined,
              maxGradeLevel: undefined,
            }));

        await tx.tutorWeeklyAvailability.createMany({
          data: weeklyAvailability.map((window) => ({
            tenantId: tenant.id,
            tutorId: tutor.id,
            weekday: window.weekday,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            modality: window.modality,
            subject: window.subject,
            minGradeLevel: window.minGradeLevel,
            maxGradeLevel: window.maxGradeLevel,
          })),
        });

        if (body.tutor.availabilityExceptions?.length) {
          await tx.tutorAvailabilityException.createMany({
            data: body.tutor.availabilityExceptions.map((exception) => ({
              tenantId: tenant.id,
              tutorId: tutor.id,
              exceptionDate: exception.exceptionDate,
              kind: exception.kind,
              startMinute: exception.startMinute,
              endMinute: exception.endMinute,
              modality: exception.modality,
              subject: exception.subject,
              minGradeLevel: exception.minGradeLevel,
              maxGradeLevel: exception.maxGradeLevel,
              notes: exception.notes,
            })),
          });
        }
      }

      const service = await tx.service.create({
        data: {
          tenantId: tenant.id,
          serviceCode: body.service.serviceCode,
          name: body.service.name,
          defaultHourlyRateCents: body.service.hourlyRateCents,
        },
      });

      const agreement = await tx.serviceAgreement.create({
        data: {
          tenantId: tenant.id,
          accountId: account.id,
          serviceId: service.id,
          status: AgreementStatus.ACTIVE,
          startDate: new Date(),
          hourlyRateCents: body.service.hourlyRateCents,
          createdByUserId: admin.id,
        },
      });

      const student = await tx.student.create({
        data: {
          tenantId: tenant.id,
          accountId: account.id,
          fullName: body.student.fullName,
          gradeLevel: body.student.gradeLevel,
        },
      });

      if (subjectNeeds.length) {
        await tx.studentSubject.createMany({
          data: subjectNeeds.map((subjectNeed) => ({
            studentId: student.id,
            subject: subjectNeed.subject,
            targetLevel: subjectNeed.targetLevel,
            preferredModality: subjectNeed.preferredModality,
          })),
        });
      }

      if (parentUserId) {
        await tx.studentGuardian.create({
          data: {
            tenantId: tenant.id,
            studentId: student.id,
            guardianUserId: parentUserId,
            relationshipLabel: "Parent",
            isPrimary: true,
          },
        });
      }

      if (tutorId) {
        await tx.studentTutorPreference.create({
          data: {
            tenantId: tenant.id,
            studentId: student.id,
            tutorId,
            subject: "ANY",
            rank: 1,
          },
        });
      }

      const enrollment = await tx.enrollment.create({
        data: {
          tenantId: tenant.id,
          agreementId: agreement.id,
          studentId: student.id,
          tutorId,
          modality: subjectNeeds[0]?.preferredModality ?? SessionModality.ONLINE,
          status: "ACTIVE",
          startDate: new Date(),
        },
      });

      return {
        tenantId: tenant.id,
        adminUserId: admin.id,
        accountId: account.id,
        studentId: student.id,
        tutorId,
        agreementId: agreement.id,
        enrollmentId: enrollment.id,
      };
    });

    return NextResponse.json(created, { status: 201 });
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
