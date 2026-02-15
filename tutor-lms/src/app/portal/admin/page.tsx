import { SessionModality } from "@prisma/client";

import { prisma } from "@/lib/prisma";

function modalityLabel(modality: SessionModality) {
  return modality === SessionModality.IN_PERSON ? "In-person" : "Online";
}

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default async function AdminPage() {
  const tenant = await prisma.tenant.findFirst({
    include: {
      taxConfig: true,
      _count: {
        select: {
          accounts: true,
          students: true,
          tutors: true,
          invoices: true,
          sessions: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!tenant) {
    return (
      <section className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">Admin Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">No tenant data yet.</p>
      </section>
    );
  }

  const [sampleStudent, recentPayments, invoiceAgg] = await Promise.all([
    prisma.student.findFirst({
      where: { tenantId: tenant.id },
      include: {
        subjects: true,
        preferredTutors: { orderBy: { rank: "asc" } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.payment.findMany({
      where: { tenantId: tenant.id },
      include: { account: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
      take: 5,
    }),
    prisma.invoice.aggregate({
      where: { tenantId: tenant.id },
      _sum: { totalCents: true, balanceCents: true, taxCents: true },
    }),
  ]);

  let matchingPreview: Array<{
    tutorName: string;
    subject: string;
    modality: SessionModality;
    preferred: boolean;
  }> = [];

  if (sampleStudent?.subjects[0]) {
    const subject = sampleStudent.subjects[0];
    const caps = await prisma.tutorCapability.findMany({
      where: {
        tenantId: tenant.id,
        subject: subject.subject,
        modality: subject.preferredModality ?? SessionModality.ONLINE,
        isActive: true,
      },
      include: {
        tutor: {
          include: {
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
      take: 5,
    });

    const preferredTutorIds = new Set(sampleStudent.preferredTutors.map((pref) => pref.tutorId));

    matchingPreview = caps.map((cap) => ({
      tutorName: `${cap.tutor.user.firstName} ${cap.tutor.user.lastName}`,
      subject: cap.subject,
      modality: cap.modality,
      preferred: preferredTutorIds.has(cap.tutorId),
    }));
  }

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Admin Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Tenant operations, matching, billing, and cashflow controls.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Accounts", tenant._count.accounts],
          ["Students", tenant._count.students],
          ["Tutors", tenant._count.tutors],
          ["Sessions", tenant._count.sessions],
          ["Invoices", tenant._count.invoices],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-lg border p-4">
            <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border p-4 text-sm">
          <div className="font-medium">Billing snapshot</div>
          <ul className="mt-2 space-y-1 text-zinc-700">
            <li>Total invoiced: {formatCents(invoiceAgg._sum.totalCents ?? 0)}</li>
            <li>Open balance: {formatCents(invoiceAgg._sum.balanceCents ?? 0)}</li>
            <li>Tax invoiced: {formatCents(invoiceAgg._sum.taxCents ?? 0)}</li>
          </ul>
        </div>

        <div className="rounded-lg border p-4 text-sm">
          <div className="font-medium">Tax profile (California-ready)</div>
          {tenant.taxConfig ? (
            <ul className="mt-2 space-y-1 text-zinc-700">
              <li>State: {tenant.taxConfig.stateCode}</li>
              <li>Region: {tenant.taxConfig.regionName ?? "Not set"}</li>
              <li>
                Default sales tax: {(tenant.taxConfig.defaultSalesTaxBps / 100).toFixed(2)}%
              </li>
              <li>
                Tutoring services taxable: {tenant.taxConfig.tutoringServicesTaxable ? "Yes" : "No"}
              </li>
            </ul>
          ) : (
            <div className="mt-2 text-zinc-500">No tax profile configured.</div>
          )}
        </div>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Matching preview</div>
        {matchingPreview.length === 0 ? (
          <div className="mt-2 text-zinc-500">No matching candidates yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {matchingPreview.map((item) => (
              <li key={`${item.tutorName}-${item.subject}-${item.modality}`}>
                {item.tutorName} · {item.subject} · {modalityLabel(item.modality)}
                {item.preferred ? " · preferred" : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Recent payments</div>
        {recentPayments.length === 0 ? (
          <div className="mt-2 text-zinc-500">No payments posted yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {recentPayments.map((payment) => (
              <li key={payment.id}>
                {payment.account.name} · {formatCents(payment.amountCents)} · {payment.method}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
