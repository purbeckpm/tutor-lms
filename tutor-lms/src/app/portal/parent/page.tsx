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
        include: { subjects: true },
        orderBy: { createdAt: "asc" },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 8,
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

  const totalBalance = account.invoices.reduce((sum, invoice) => sum + invoice.balanceCents, 0);

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Parent Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">Account: {account.name}</p>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Billing summary</div>
        <div className="mt-2 text-zinc-700">Open balance: {formatCents(totalBalance)}</div>
        <ul className="mt-2 space-y-1 text-zinc-700">
          {account.invoices.map((invoice) => (
            <li key={invoice.id}>
              {invoice.invoiceNumber} · {invoice.status} · {formatCents(invoice.totalCents)}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Student overview</div>
        <ul className="mt-2 space-y-2 text-zinc-700">
          {account.students.map((student) => (
            <li key={student.id}>
              <div className="font-medium">{student.fullName}</div>
              <div className="text-xs text-zinc-500">
                {student.subjects.map((subject) => subject.subject).join(", ") || "No subjects"}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
