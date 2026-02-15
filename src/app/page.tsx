import { prisma } from "@/lib/prisma";

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

async function getSnapshot() {
  try {
    const [
      tenants,
      accounts,
      students,
      sessions,
      invoices,
      latestStudents,
      latestSessions,
      latestInvoices,
    ] = await Promise.all([
      prisma.tenant.count(),
      prisma.account.count(),
      prisma.student.count(),
      prisma.tutoringSession.count(),
      prisma.invoice.count(),
      prisma.student.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { account: { select: { name: true } } },
      }),
      prisma.tutoringSession.findMany({
        orderBy: { startsAt: "desc" },
        take: 5,
        include: {
          student: { select: { fullName: true } },
        },
      }),
      prisma.invoice.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          invoiceNumber: true,
          status: true,
          totalCents: true,
          account: { select: { name: true } },
        },
      }),
    ]);

    return {
      tenants,
      accounts,
      students,
      sessions,
      invoices,
      latestStudents,
      latestSessions,
      latestInvoices,
      ok: true,
    };
  } catch {
    return {
      tenants: 0,
      accounts: 0,
      students: 0,
      sessions: 0,
      invoices: 0,
      latestStudents: [],
      latestSessions: [],
      latestInvoices: [],
      ok: false,
    };
  }
}

function Card({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}

export default async function Home() {
  const s = await getSnapshot();

  return (
    <main className="min-h-screen bg-zinc-50 px-6 py-10 text-zinc-900">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Tutor LMS — Admin Preview</h1>
          <p className="text-zinc-600">Core backend and first operational dashboard.</p>
          <a
            href="/login"
            className="inline-block rounded-md border bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100"
          >
            Open Demo Login
          </a>
        </header>

        {!s.ok && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            Could not reach database. Confirm <code>DATABASE_URL</code>, then run prisma migrate.
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Card label="Tenants" value={s.tenants} />
          <Card label="Accounts" value={s.accounts} />
          <Card label="Students" value={s.students} />
          <Card label="Sessions" value={s.sessions} />
          <Card label="Invoices" value={s.invoices} />
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Recent Students</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {s.latestStudents.length === 0 ? (
                <li className="text-zinc-500">No students yet.</li>
              ) : (
                s.latestStudents.map((student) => (
                  <li key={student.id} className="flex items-center justify-between">
                    <span>{student.fullName}</span>
                    <span className="text-zinc-500">{student.account.name}</span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Recent Sessions</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {s.latestSessions.length === 0 ? (
                <li className="text-zinc-500">No sessions yet.</li>
              ) : (
                s.latestSessions.map((session) => (
                  <li key={session.id} className="flex items-center justify-between gap-3">
                    <span className="truncate">{session.student.fullName}</span>
                    <span className="text-zinc-500">{session.durationHours}h</span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Recent Invoices</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {s.latestInvoices.length === 0 ? (
                <li className="text-zinc-500">No invoices yet.</li>
              ) : (
                s.latestInvoices.map((invoice) => (
                  <li key={invoice.invoiceNumber} className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span>{invoice.invoiceNumber}</span>
                      <span>{formatCents(invoice.totalCents)}</span>
                    </div>
                    <div className="text-xs text-zinc-500">
                      {invoice.account.name} · {invoice.status}
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        </section>

        <section className="rounded-xl border bg-white p-6 shadow-sm text-sm text-zinc-700">
          <h2 className="text-lg font-semibold text-zinc-900">Current Guarantees</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5">
            <li>PostgreSQL relational backend with strict foreign keys.</li>
            <li>Whole-hour instructional model (no half-hour sessions).</li>
            <li>Invoice generation from completed, uninvoiced sessions.</li>
            <li>Matching model supports preferred tutors + subject/level/modality.</li>
            <li>California-ready tenant tax configuration in billing flow.</li>
            <li>Migrations + seed + production build are passing.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
