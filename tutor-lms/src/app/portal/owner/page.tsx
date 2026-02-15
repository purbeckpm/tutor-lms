import { RoleType, SessionRequestStatus } from "@prisma/client";

import OwnerTimezoneSettings from "@/components/owner-timezone-settings";
import { prisma } from "@/lib/prisma";

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default async function OwnerPage() {
  const [
    tenantCount,
    accountCount,
    invoiceAgg,
    paymentAgg,
    taxConfigs,
    requestAgg,
    availabilityCount,
    ownerForSettings,
  ] = await Promise.all([
      prisma.tenant.count(),
      prisma.account.count(),
      prisma.invoice.aggregate({
        _sum: { totalCents: true, balanceCents: true, taxCents: true },
      }),
      prisma.payment.aggregate({
        _sum: { amountCents: true },
      }),
      prisma.tenantTaxConfig.findMany({
        select: {
          tenantId: true,
          stateCode: true,
          regionName: true,
          defaultSalesTaxBps: true,
        },
        orderBy: { createdAt: "asc" },
        take: 5,
      }),
      prisma.sessionRequest.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.tutorWeeklyAvailability.count({ where: { isActive: true } }),
      prisma.userRole.findFirst({
        where: {
          role: RoleType.OWNER,
          user: { status: "ACTIVE" },
        },
        include: {
          user: { select: { id: true, timezone: true } },
          tenant: { select: { id: true, timezone: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  const invoicedTotal = invoiceAgg._sum.totalCents ?? 0;
  const openBalance = invoiceAgg._sum.balanceCents ?? 0;
  const collected = paymentAgg._sum.amountCents ?? 0;
  const taxCharged = invoiceAgg._sum.taxCents ?? 0;

  const pending = requestAgg.find((item) => item.status === SessionRequestStatus.PENDING_REVIEW)?._count
    ._all ?? 0;

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Owner Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">Cross-company financial and scheduling posture.</p>
      </div>

      {ownerForSettings ? (
        <OwnerTimezoneSettings
          tenantId={ownerForSettings.tenant.id}
          userId={ownerForSettings.user.id}
          initialTimezone={ownerForSettings.user.timezone ?? ownerForSettings.tenant.timezone}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Tenants</div>
          <div className="mt-1 text-2xl font-semibold">{tenantCount}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Accounts</div>
          <div className="mt-1 text-2xl font-semibold">{accountCount}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Invoiced</div>
          <div className="mt-1 text-2xl font-semibold">{formatCents(invoicedTotal)}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Collected</div>
          <div className="mt-1 text-2xl font-semibold">{formatCents(collected)}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Open A/R</div>
          <div className="mt-1 text-2xl font-semibold">{formatCents(openBalance)}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Pending Requests</div>
          <div className="mt-1 text-2xl font-semibold">{pending}</div>
        </div>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Scheduling coverage</div>
        <ul className="mt-2 space-y-1 text-zinc-700">
          <li>Active weekly availability windows: {availabilityCount}</li>
          <li>Pending scheduling approvals: {pending}</li>
        </ul>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Tax charging snapshot</div>
        <div className="mt-2 text-zinc-700">Total tax invoiced: {formatCents(taxCharged)}</div>
        <ul className="mt-2 space-y-1 text-zinc-700">
          {taxConfigs.length === 0 ? (
            <li className="text-zinc-500">No tenant tax configs yet.</li>
          ) : (
            taxConfigs.map((config) => (
              <li key={config.tenantId}>
                {config.regionName ? `${config.regionName}, ` : ""}
                {config.stateCode} · {(config.defaultSalesTaxBps / 100).toFixed(2)}%
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
