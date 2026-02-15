import { prisma } from "@/lib/prisma";

export default async function StudentPage() {
  const student = await prisma.student.findFirst({
    include: {
      account: { select: { name: true } },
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
      sessionRequests: {
        include: {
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
        <div className="font-medium">Preferred tutors</div>
        {student.preferredTutors.length === 0 ? (
          <div className="mt-2 text-zinc-500">No preferred tutors selected.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {student.preferredTutors.map((pref) => (
              <li key={pref.id}>
                Rank {pref.rank}: {pref.tutor.user.firstName} {pref.tutor.user.lastName} ({pref.subject})
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Scheduling requests</div>
        {student.sessionRequests.length === 0 ? (
          <div className="mt-2 text-zinc-500">No requests yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {student.sessionRequests.map((request) => (
              <li key={request.id}>
                {request.subject} · {request.modality} · {request.status}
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
        <div className="font-medium">Session history</div>
        {student.sessions.length === 0 ? (
          <div className="mt-2 text-zinc-500">No sessions yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {student.sessions.map((session) => (
              <li key={session.id}>
                {new Date(session.startsAt).toLocaleString()} · {session.durationHours}h ·
                {` ${session.status} · ${session.modality === "IN_PERSON" ? "In-person" : "Online"} · `}
                {session.tutor.user.firstName} {session.tutor.user.lastName}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
