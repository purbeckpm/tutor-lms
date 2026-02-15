import { SessionRequestStatus } from "@prisma/client";

import ParentPlanningManager from "@/components/parent-planning-manager";
import { prisma } from "@/lib/prisma";

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default async function ParentPage() {
  const account = await prisma.account.findFirst({
    include: {
      students: {
        include: {
          subjects: true,
          preferredTutors: {
            include: {
              tutor: {
                include: {
                  user: { select: { firstName: true, lastName: true } },
                },
              },
            },
            orderBy: { rank: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 8,
      },
      payments: {
        orderBy: { receivedAt: "desc" },
        take: 8,
      },
      hourBlocks: {
        orderBy: { purchasedAt: "desc" },
        take: 8,
      },
      weeklyPlanningRequests: {
        include: {
          student: { select: { fullName: true } },
          slots: {
            orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
            take: 8,
          },
        },
        orderBy: [{ weekStartDate: "desc" }, { createdAt: "desc" }],
        take: 8,
      },
      sessionRequests: {
        include: {
          student: { select: { fullName: true } },
          assignedTutor: {
            include: {
              user: { select: { firstName: true, lastName: true } },
            },
          },
          sessions: {
            select: { startsAt: true, status: true },
            take: 1,
            orderBy: { startsAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!account) {
    return (
      <section className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">Parent Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">No account found yet.</p>
      </section>
    );
  }

  const tutorSubjects = await prisma.tutorCapability.findMany({
    where: {
      tenantId: account.tenantId,
      isActive: true,
      tutor: { isActive: true },
    },
    select: { subject: true },
    distinct: ["subject"],
    orderBy: { subject: "asc" },
  });

  const totalBalance = account.invoices.reduce((sum, invoice) => sum + invoice.balanceCents, 0);
  const pendingRequests = account.sessionRequests.filter(
    (request) => request.status === SessionRequestStatus.PENDING_REVIEW,
  ).length;

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Parent Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">Account: {account.name}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border p-4 text-sm">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Open Balance</div>
          <div className="mt-1 text-2xl font-semibold">{formatCents(totalBalance)}</div>
        </div>
        <div className="rounded-lg border p-4 text-sm">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Requests Pending Review</div>
          <div className="mt-1 text-2xl font-semibold">{pendingRequests}</div>
        </div>
        <div className="rounded-lg border p-4 text-sm">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Students</div>
          <div className="mt-1 text-2xl font-semibold">{account.students.length}</div>
        </div>
      </div>

      <ParentPlanningManager
        tenantId={account.tenantId}
        accountId={account.id}
        students={account.students.map((student) => ({
          id: student.id,
          fullName: student.fullName,
          subjects: student.subjects.map((subject) => subject.subject),
        }))}
        availableSubjects={tutorSubjects.map((row) => row.subject)}
        initialHourBlocks={account.hourBlocks.map((block) => ({
          id: block.id,
          purchasedHours: block.purchasedHours,
          consumedHours: block.consumedHours,
          hourlyRateCents: block.hourlyRateCents,
          status: block.status,
        }))}
      />

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Weekly planning requests</div>
        {account.weeklyPlanningRequests.length === 0 ? (
          <div className="mt-2 text-zinc-500">No week-ahead requests yet.</div>
        ) : (
          <ul className="mt-3 space-y-1 text-zinc-700">
            {account.weeklyPlanningRequests.map((request) => (
              <li key={request.id}>
                {request.student.fullName} · week {new Date(request.weekStartDate).toLocaleDateString()} ·
                {` ${request.totalRequestedHours}h · ${request.status}`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Scheduling requests</div>
        <p className="mt-1 text-zinc-500">
          Parent submits requests; tutor/admin confirms based on availability and matching.
        </p>
        {account.sessionRequests.length === 0 ? (
          <div className="mt-2 text-zinc-500">No scheduling requests yet.</div>
        ) : (
          <ul className="mt-3 space-y-1 text-zinc-700">
            {account.sessionRequests.map((request) => (
              <li key={request.id}>
                {request.student.fullName} · {request.subject} · {request.modality} ·
                {` ${request.status}`}
                {request.sessions[0]
                  ? ` · booked ${new Date(request.sessions[0].startsAt).toLocaleString()}`
                  : ""}
                {request.assignedTutor
                  ? ` · ${request.assignedTutor.user.firstName} ${request.assignedTutor.user.lastName}`
                  : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Recent payments</div>
        {account.payments.length === 0 ? (
          <div className="mt-2 text-zinc-500">No payments posted yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {account.payments.map((payment) => (
              <li key={payment.id}>
                {new Date(payment.receivedAt).toLocaleDateString()} ·
                {` ${formatCents(payment.amountCents)} · ${payment.method}`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Student overview</div>
        <ul className="mt-2 space-y-3 text-zinc-700">
          {account.students.map((student) => (
            <li key={student.id}>
              <div className="font-medium">{student.fullName}</div>
              <div className="text-xs text-zinc-500">
                {student.subjects
                  .map((subject) => {
                    const modality = subject.preferredModality
                      ? subject.preferredModality === "IN_PERSON"
                        ? "in-person"
                        : "online"
                      : "any modality";
                    return `${subject.subject} (${modality})`;
                  })
                  .join(", ") || "No subjects"}
              </div>
              <div className="mt-1 text-xs text-zinc-500">
                Preferred tutors: {student.preferredTutors.length}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
