import { prisma } from "@/lib/prisma";

async function getSnapshot() {
  try {
    const [tenants, accounts, students, sessions, invoices] = await Promise.all([
      prisma.tenant.count(),
      prisma.account.count(),
      prisma.student.count(),
      prisma.tutoringSession.count(),
      prisma.invoice.count(),
    ]);

    return { tenants, accounts, students, sessions, invoices, ok: true };
  } catch {
    return { tenants: 0, accounts: 0, students: 0, sessions: 0, invoices: 0, ok: false };
  }
}

export default async function Home() {
  const snapshot = await getSnapshot();

  return (
    <main className="min-h-screen bg-zinc-50 px-6 py-10 text-zinc-900">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Tutor LMS Platform</h1>
          <p className="text-zinc-600">
            CRM + tutoring delivery + hourly billing backbone.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Tenants", snapshot.tenants],
            ["Accounts", snapshot.accounts],
            ["Students", snapshot.students],
            ["Sessions", snapshot.sessions],
            ["Invoices", snapshot.invoices],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="text-sm text-zinc-500">{label}</div>
              <div className="mt-1 text-2xl font-semibold">{value}</div>
            </div>
          ))}
        </section>

        {!snapshot.ok && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            Could not reach database. Verify <code>DATABASE_URL</code> and run migrations.
          </div>
        )}

        <section className="rounded-xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Core Rule</h2>
          <p className="mt-2 text-zinc-700">
            All work is taught and billed in whole hours only. No half-hour sessions.
          </p>
        </section>

        <section className="rounded-xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Useful Endpoints</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-zinc-700">
            <li>
              <code>POST /api/v1/bootstrap</code> — create tenant + starter records
            </li>
            <li>
              <code>GET/POST /api/v1/students</code>
            </li>
            <li>
              <code>GET/POST /api/v1/sessions</code>
            </li>
            <li>
              <code>POST /api/v1/invoices/generate</code>
            </li>
          </ul>
          <p className="mt-4 text-sm text-zinc-500">
            Product docs live in workspace: <code>docs/PRD.md</code> and <code>docs/schema.sql</code>.
          </p>
        </section>
      </div>
    </main>
  );
}
