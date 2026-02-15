import bcrypt from "bcryptjs";
import {
  AgreementStatus,
  AvailabilityExceptionKind,
  PrismaClient,
  RoleType,
  SessionModality,
  SessionRequestSource,
  SessionStatus,
  WeeklyPlanningRequestSource,
  WeeklyPlanningSlotFlexibility,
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

  const [adminHash, parentHash, tutorHash, tutor2Hash] = await Promise.all([
    bcrypt.hash("ChangeMe123!", 10),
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

    await tx.tenantTaxConfig.create({
      data: {
        tenantId: tenant.id,
        stateCode: "CA",
        regionName: "San Diego County",
        defaultSalesTaxBps: 775,
        tutoringServicesTaxable: false,
        materialsTaxable: true,
      },
    });

    const admin = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: adminEmail,
        passwordHash: adminHash,
        firstName: "Demo",
        lastName: "Admin",
        timezone: "America/Los_Angeles",
        status: "ACTIVE",
      },
    });

    await tx.userRole.createMany({
      data: [
        { tenantId: tenant.id, userId: admin.id, role: RoleType.OWNER },
        { tenantId: tenant.id, userId: admin.id, role: RoleType.ADMIN },
      ],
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

    const tutor2User = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: "tutor2@demo.local",
        passwordHash: tutor2Hash,
        firstName: "Morgan",
        lastName: "Tutor",
        status: "ACTIVE",
      },
    });

    await tx.userRole.createMany({
      data: [
        { tenantId: tenant.id, userId: tutorUser.id, role: RoleType.TUTOR },
        { tenantId: tenant.id, userId: tutor2User.id, role: RoleType.TUTOR },
      ],
    });

    const tutor = await tx.tutor.create({
      data: {
        tenantId: tenant.id,
        userId: tutorUser.id,
        hourlyPayRateCents: 3000,
      },
    });

    const tutor2 = await tx.tutor.create({
      data: {
        tenantId: tenant.id,
        userId: tutor2User.id,
        hourlyPayRateCents: 3200,
      },
    });

    await tx.tutorCapability.createMany({
      data: [
        {
          tenantId: tenant.id,
          tutorId: tutor.id,
          subject: "Math",
          modality: SessionModality.ONLINE,
          minGradeLevel: 6,
          maxGradeLevel: 10,
        },
        {
          tenantId: tenant.id,
          tutorId: tutor2.id,
          subject: "Math",
          modality: SessionModality.IN_PERSON,
          minGradeLevel: 7,
          maxGradeLevel: 12,
        },
      ],
    });

    await tx.tutorWeeklyAvailability.createMany({
      data: [
        { tenantId: tenant.id, tutorId: tutor.id, weekday: 1, startMinute: 540, endMinute: 1020, modality: SessionModality.ONLINE, subject: "ANY" },
        { tenantId: tenant.id, tutorId: tutor.id, weekday: 2, startMinute: 540, endMinute: 1020, modality: SessionModality.ONLINE, subject: "ANY" },
        { tenantId: tenant.id, tutorId: tutor.id, weekday: 3, startMinute: 540, endMinute: 1020, modality: SessionModality.ONLINE, subject: "ANY" },
        { tenantId: tenant.id, tutorId: tutor.id, weekday: 4, startMinute: 540, endMinute: 1020, modality: SessionModality.ONLINE, subject: "ANY" },
        { tenantId: tenant.id, tutorId: tutor.id, weekday: 5, startMinute: 540, endMinute: 1020, modality: SessionModality.ONLINE, subject: "ANY" },
        { tenantId: tenant.id, tutorId: tutor2.id, weekday: 1, startMinute: 600, endMinute: 1080, modality: SessionModality.IN_PERSON, subject: "Math" },
        { tenantId: tenant.id, tutorId: tutor2.id, weekday: 3, startMinute: 600, endMinute: 1080, modality: SessionModality.IN_PERSON, subject: "Math" },
      ],
    });

    await tx.tutorAvailabilityException.create({
      data: {
        tenantId: tenant.id,
        tutorId: tutor.id,
        exceptionDate: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2),
        kind: AvailabilityExceptionKind.BLOCK,
        startMinute: 780,
        endMinute: 900,
        notes: "Doctor appointment",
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
        {
          studentId: student.id,
          subject: "Math",
          targetLevel: 8,
          preferredModality: SessionModality.ONLINE,
        },
        {
          studentId: student.id,
          subject: "Science",
          targetLevel: 8,
          preferredModality: SessionModality.ONLINE,
        },
      ],
    });

    await tx.studentTutorPreference.createMany({
      data: [
        {
          tenantId: tenant.id,
          studentId: student.id,
          tutorId: tutor.id,
          subject: "ANY",
          rank: 1,
        },
        {
          tenantId: tenant.id,
          studentId: student.id,
          tutorId: tutor2.id,
          subject: "Math",
          rank: 2,
        },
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
        modality: SessionModality.ONLINE,
        status: "ACTIVE",
        startDate: now,
      },
    });

    const hourBlock = await tx.hourBlock.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        agreementId: agreement.id,
        createdByUserId: admin.id,
        label: "80h Package",
        purchasedHours: 80,
        consumedHours: 0,
        hourlyRateCents: 5000,
        missedExcusedFeeCents: 0,
        missedUnexcusedFeeCents: 2500,
        status: "ACTIVE",
        notes: "Prepaid package",
      },
    });

    await tx.hourBlockUsage.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        hourBlockId: hourBlock.id,
        kind: "PURCHASE",
        hoursDelta: 80,
        rateCents: 5000,
        feeCents: 0,
        createdByUserId: admin.id,
        notes: "Initial package",
      },
    });

    const nextMonday = new Date(now);
    const day = nextMonday.getUTCDay();
    const daysUntilMonday = (8 - day) % 7 || 7;
    nextMonday.setUTCDate(nextMonday.getUTCDate() + daysUntilMonday);
    nextMonday.setUTCHours(0, 0, 0, 0);

    await tx.weeklyPlanningRequest.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        studentId: student.id,
        requestedByUserId: parent.id,
        preferredTutorId: tutor.id,
        weekStartDate: nextMonday,
        source: WeeklyPlanningRequestSource.PARENT,
        totalRequestedHours: 2,
        notes: "Prefer after school",
        slots: {
          create: [
            {
              tenantId: tenant.id,
              weekday: 1,
              startMinute: 16 * 60,
              durationHours: 1,
              subject: "Math",
              targetLevel: 8,
              modality: SessionModality.ONLINE,
              flexibility: WeeklyPlanningSlotFlexibility.PREFERRED_HOUR,
              requestedTutorId: tutor.id,
            },
            {
              tenantId: tenant.id,
              weekday: 3,
              startMinute: 16 * 60,
              durationHours: 1,
              subject: "Science",
              targetLevel: 8,
              modality: SessionModality.ONLINE,
              flexibility: WeeklyPlanningSlotFlexibility.PREFERRED_HOUR,
              requestedTutorId: tutor.id,
            },
          ],
        },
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
        modality: SessionModality.ONLINE,
        status: SessionStatus.COMPLETED,
        summary: "Initial assessment + goal setting",
        createdByUserId: tutorUser.id,
      },
    });

    const pendingRequest = await tx.sessionRequest.create({
      data: {
        tenantId: tenant.id,
        accountId: account.id,
        studentId: student.id,
        requestedByUserId: parent.id,
        requestedForTutorId: tutor.id,
        subject: "Math",
        targetLevel: 8,
        modality: SessionModality.ONLINE,
        windowStartAt: new Date(hourAligned.getTime() + 24 * 60 * 60 * 1000),
        windowEndAt: new Date(hourAligned.getTime() + 4 * 24 * 60 * 60 * 1000),
        durationHours: 1,
        source: SessionRequestSource.PARENT,
        notes: "Prefer after school if possible",
      },
    });

    return {
      tenantId: tenant.id,
      adminEmail,
      parentEmail: parent.email,
      tutorEmail: tutorUser.email,
      tutor2Email: tutor2User.email,
      accountId: account.id,
      studentId: student.id,
      sessionId: session.id,
      pendingRequestId: pendingRequest.id,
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
