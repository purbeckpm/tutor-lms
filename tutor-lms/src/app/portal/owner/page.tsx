import { prisma } from "@/lib/prisma";

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default async function OwnerPage() {
  const [tenantCount, accountCount, totalInvoiceCents, openBalanceCents] = await Promise.all([
    prisma.tenant.count(),
    prisma.account.count(),
    prisma.invoice.aggregate({ _sum: { totalCents: true, balanceCents: true } }),
    prisma.invoice.aggregate({ _sum: { balanceCents: true } }),
  ]);

  return (
    <section className="rounded-xl border bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold">Owner Workspace</h1>
      <p className="mt-2 text-sm text-zinc-600">Cross-company performance snapshot.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Tenants</div>
          <div className="mt-1 text-2xl font-semibold">{tenantCount}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Accounts</div>
          <div className="mt-1 text-2xl font-semibold">{accountCount}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Invoiced Revenue</div>
          <div className="mt-1 text-2xl font-semibold">
            {formatCents(totalInvoiceCents._sum.totalCents ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-zinc-500">Open Balance</div>
          <div className="mt-1 text-2xl font-semibold">
            {formatCents(openBalanceCents._sum.balanceCents ?? 0)}
          </div>
        </div>
      </div>
    </section>
  );
}
