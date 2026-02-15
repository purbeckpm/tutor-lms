import bcrypt from "bcryptjs";
import { AgreementStatus, RoleType } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";

import { prisma } from "@/lib/prisma";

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
    })
    .optional(),
  student: z.object({
    fullName: z.string().min(1),
    gradeLevel: z.string().optional(),
    subjects: z.array(z.string().min(1)).default([]),
  }),
  service: z.object({
    serviceCode: z.string().min(1).default("TUTORING_1ON1"),
    name: z.string().min(1).default("1:1 Tutoring"),
    hourlyRateCents: z.number().int().nonnegative(),
  }),
});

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

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: body.tenantName },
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

      await tx.userRole.create({
        data: {
          tenantId: tenant.id,
          userId: admin.id,
          role: RoleType.ADMIN,
        },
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

      if (body.student.subjects.length) {
        await tx.studentSubject.createMany({
          data: [...new Set(body.student.subjects)].map((subject) => ({
            studentId: student.id,
            subject,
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

      const enrollment = await tx.enrollment.create({
        data: {
          tenantId: tenant.id,
          agreementId: agreement.id,
          studentId: student.id,
          tutorId,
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
