import { SessionRequestStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";

export default async function TutorPage() {
  const tutor = await prisma.tutor.findFirst({
    where: { isActive: true },
    include: {
      user: { select: { firstName: true, lastName: true } },
      capabilities: {
        where: { isActive: true },
        orderBy: [{ subject: "asc" }, { modality: "asc" }],
      },
      weeklyAvailabilities: {
        where: { isActive: true },
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
      },
      availabilityExceptions: {
        where: { isActive: true },
        orderBy: { exceptionDate: "asc" },
        take: 8,
      },
      preferredByStudents: {
        include: {
          student: { select: { fullName: true } },
        },
        orderBy: { rank: "asc" },
        take: 5,
      },
      sessions: {
        include: { student: { select: { fullName: true } } },
        orderBy: { startsAt: "desc" },
        take: 8,
      },
      assignedSessionRequests: {
        where: { status: SessionRequestStatus.PENDING_REVIEW },
        include: { student: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 8,
      },
    },
  });

  if (!tutor) {
    return (
      <section className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">Tutor Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">No tutor account found yet.</p>
      </section>
    );
  }

  return (
    <section className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-semibold">Tutor Workspace</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Logged in as {tutor.user.firstName} {tutor.user.lastName}
        </p>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Pending scheduling requests</div>
        {tutor.assignedSessionRequests.length === 0 ? (
          <div className="mt-2 text-zinc-500">No pending requests assigned.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {tutor.assignedSessionRequests.map((request) => (
              <li key={request.id}>
                {request.student.fullName} · {request.subject} · {request.modality}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Weekly availability</div>
        {tutor.weeklyAvailabilities.length === 0 ? (
          <div className="mt-2 text-zinc-500">No weekly availability set yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {tutor.weeklyAvailabilities.map((availability) => (
              <li key={availability.id}>
                Day {availability.weekday} · {availability.startMinute}-{availability.endMinute} ·
                {` ${availability.modality} · ${availability.subject}`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Availability exceptions</div>
        {tutor.availabilityExceptions.length === 0 ? (
          <div className="mt-2 text-zinc-500">No availability exceptions set.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {tutor.availabilityExceptions.map((exception) => (
              <li key={exception.id}>
                {new Date(exception.exceptionDate).toLocaleDateString()} · {exception.kind} ·
                {` ${exception.startMinute ?? 0}-${exception.endMinute ?? 1440}`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Capabilities</div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700">
          {tutor.capabilities.map((cap) => (
            <li key={cap.id}>
              {cap.subject} · {cap.modality === "IN_PERSON" ? "In-person" : "Online"}
              {cap.minGradeLevel || cap.maxGradeLevel
                ? ` · grades ${cap.minGradeLevel ?? "?"}-${cap.maxGradeLevel ?? "?"}`
                : ""}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Preferred by students</div>
        {tutor.preferredByStudents.length === 0 ? (
          <div className="mt-2 text-zinc-500">No preference links yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {tutor.preferredByStudents.map((pref) => (
              <li key={pref.id}>
                {pref.student.fullName} · rank {pref.rank} · {pref.subject}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <div className="font-medium">Recent sessions</div>
        {tutor.sessions.length === 0 ? (
          <div className="mt-2 text-zinc-500">No sessions yet.</div>
        ) : (
          <ul className="mt-2 space-y-1 text-zinc-700">
            {tutor.sessions.map((session) => (
              <li key={session.id}>
                {session.student.fullName} · {session.durationHours}h · {session.status} ·
                {` ${session.modality === "IN_PERSON" ? "In-person" : "Online"}`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
