import bcrypt from "bcryptjs";
import {
  AgreementStatus,
  PrismaClient,
  RoleType,
  SessionStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = "admin@demo.local";

  const existing = await prisma.user.findFirst({
    where: { email: adminEmail },
    select: { id: true },
  });

  if (existing) {
    console.log("Seed skipped: demo admin already exists");
    return;
  }

  const [adminHash, parentHash, tutorHash] = await Promise.all([
    bcrypt.hash("ChangeMe123!", 10),
    bcrypt.hash("ChangeMe123!", 10),
    bcrypt.hash("ChangeMe123!", 10),
  ]);

  const now = new Date();
  const hourAligned = new Date(now);
  hourAligned.setUTCMinutes(0, 0, 0);

  const result = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: { name: "Demo Tutor Company" },
    });

    const admin = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: adminEmail,
        passwordHash: adminHash,
        firstName: "Demo",
        lastName: "Admin",
        status: "ACTIVE",
      },
    });

    await tx.userRole.create({
      data: { tenantId: tenant.id, userId: admin.id, role: RoleType.ADMIN },
    });

    const parent = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: "parent@demo.local",
        passwordHash: parentHash,
        firstName: "Pat",
        lastName: "Parent",
        status: "ACTIVE",
      },
    });

    await tx.userRole.create({
      data: { tenantId: tenant.id, userId: parent.id, role: RoleType.PARENT },
    });

    const tutorUser = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: "tutor@demo.local",
        passwordHash: tutorHash,
        firstName: "Taylor",
        lastName: "Tutor",
        status: "ACTIVE",
      },
    });

    await tx.userRole.create({
      data: { tenantId: tenant.id, userId: tutorUser.id, role: RoleType.TUTOR },
    });

    const tutor = await tx.tutor.create({
      data: {
        tenantId: tenant.id,
        userId: tutorUser.id,
        hourlyPayRateCents: 3000,
      },
    });

    const account = await tx.account.create({
      data: {
        tenantId: tenant.id,
        name: "Acme Family",
        status: "ACTIVE",
        primaryEmail: "billing@acmefamily.local",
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

    const service = await tx.service.create({
      data: {
        tenantId: tenant.id,
        serviceCode: "TUTORING_1ON1",
        name: "1:1 Tutoring",
        defaultHourlyRateCents: 8500,
      },
    });

    const agreement = await tx.serviceAgreement.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        serviceId: service.id,
        status: AgreementStatus.ACTIVE,
        startDate: now,
        hourlyRateCents: 8500,
        createdByUserId: admin.id,
      },
    });

    const student = await tx.student.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        fullName: "Alex Student",
        gradeLevel: "8",
      },
    });

    await tx.studentSubject.createMany({
      data: [
        { studentId: student.id, subject: "Math" },
        { studentId: student.id, subject: "Science" },
      ],
    });

    await tx.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: student.id,
        guardianUserId: parent.id,
        relationshipLabel: "Parent",
        isPrimary: true,
      },
    });

    const enrollment = await tx.enrollment.create({
      data: {
        tenantId: tenant.id,
        agreementId: agreement.id,
        studentId: student.id,
        tutorId: tutor.id,
        status: "ACTIVE",
        startDate: now,
      },
    });

    const session = await tx.tutoringSession.create({
      data: {
        tenantId: tenant.id,
        enrollmentId: enrollment.id,
        studentId: student.id,
        tutorId: tutor.id,
        startsAt: hourAligned,
        durationHours: 1,
        status: SessionStatus.COMPLETED,
        summary: "Initial assessment + goal setting",
        createdByUserId: tutorUser.id,
      },
    });

    return {
      tenantId: tenant.id,
      adminEmail,
      parentEmail: parent.email,
      tutorEmail: tutorUser.email,
      accountId: account.id,
      studentId: student.id,
      sessionId: session.id,
    };
  });

  console.log("Seed created:", result);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
