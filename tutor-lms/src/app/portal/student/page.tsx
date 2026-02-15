import { prisma } from "@/lib/prisma";

export default async function StudentPage() {
  const student = await prisma.student.findFirst({
    include: {
      account: { select: { name: true } },
      subjects: true,
      sessions: {
        include: {
          tutor: {
            include: {
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { startsAt: "desc" },
        take: 8,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!student) {
    return (
      <section className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">Student Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">No student record found yet.</p>
      </section>
    );
  }

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Student Workspace (Read-only)</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {student.fullName} · {student.account.name}
        </p>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Learning targets</div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700">
          {student.subjects.map((subject) => (
            <li key={`${subject.studentId}-${subject.subject}`}>
              {subject.subject}
              {subject.targetLevel ? ` · level ${subject.targetLevel}` : ""}
              {subject.preferredModality
                ? ` · ${subject.preferredModality === "IN_PERSON" ? "In-person" : "Online"}`
                : ""}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Session history</div>
        {student.sessions.length === 0 ? (
          <div className="mt-2 text-zinc-500">No sessions yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {student.sessions.map((session) => (
              <li key={session.id}>
                {new Date(session.startsAt).toLocaleString()} · {session.durationHours}h ·
                {` ${session.status} · `}
                {session.tutor.user.firstName} {session.tutor.user.lastName}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
