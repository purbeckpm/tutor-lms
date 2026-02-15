"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type StudentOption = {
  id: string;
  fullName: string;
  subjects: string[];
};

type HourBlockItem = {
  id: string;
  purchasedHours: number;
  consumedHours: number;
  hourlyRateCents: number;
  status: string;
};

type BoardTutorStat = {
  tutorId: string;
  tutorName: string;
  photoUrl: string | null;
  education: string | null;
  bio: string | null;
  areaServed: string | null;
  offersOnline: boolean;
  offersInPerson: boolean;
  preferenceRank: number | null;
  recentCompletedSessions: number;
  lifetimeCompletedSessions: number;
  noShowRatePct: number;
};

type BoardSlot = {
  startMinute: number;
  durationHours: number;
  status: "OPEN" | "REQUESTED" | "CONFIRMED" | "UNAVAILABLE";
  availableTutorCount: number;
  availableTutors: BoardTutorStat[];
  pendingRequestCount: number;
  ownPendingRequestCount: number;
  ownQueuePosition: number | null;
  nextQueuePosition: number;
  requestedStatus: string | null;
  confirmedStatus: string | null;
};

type BoardDay = {
  weekday: number;
  date: string;
  slots: BoardSlot[];
};

type AvailabilityBoard = {
  timezone: string;
  startHour: number;
  endHour: number;
  eligibleTutorCount: number;
  submittedTutorCount: number;
  days: BoardDay[];
};

type SelectedSlot = {
  date: string;
  weekday: number;
  startMinute: number;
  requestedTutorId: string | null;
  availableTutors: BoardTutorStat[];
};

const MODALITIES = ["ONLINE", "IN_PERSON"] as const;

function dollarsToCents(value: string) {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.round(parsed * 100));
}

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function nextMonday() {
  const now = new Date();
  const day = now.getDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() + daysUntilMonday);
  return monday.toISOString().slice(0, 10);
}

function hourLabel(hour: number) {
  const suffix = hour >= 12 ? "PM" : "AM";
  const display = ((hour + 11) % 12) + 1;
  return `${display}${suffix}`;
}

function weekdayLabel(weekday: number) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday] ?? "?";
}

export default function ParentPlanningManager({
  tenantId,
  accountId,
  students,
  availableSubjects,
  initialHourBlocks,
}: {
  tenantId: string;
  accountId: string;
  students: StudentOption[];
  availableSubjects: string[];
  initialHourBlocks: HourBlockItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [hourBlocks, setHourBlocks] = useState(initialHourBlocks);

  const [purchaseForm, setPurchaseForm] = useState({
    purchasedHours: 80,
    hourlyRate: "50",
    missedExcusedFee: "0",
    missedUnexcusedFee: "50",
    notes: "",
  });

  const firstStudent = students[0];
  const firstSubject = firstStudent?.subjects[0] ?? availableSubjects[0] ?? "Math";

  const [requestForm, setRequestForm] = useState({
    studentId: firstStudent?.id ?? "",
    weekStartDate: nextMonday(),
    durationHours: 1,
    subject: firstSubject,
    modality: "ONLINE",
    startHour: 14,
    endHour: 21,
    notes: "",
  });

  const [board, setBoard] = useState<AvailabilityBoard | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<Record<string, SelectedSlot>>({});

  const selectedStudent = useMemo(
    () => students.find((student) => student.id === requestForm.studentId),
    [students, requestForm.studentId],
  );

  const selectableSubjects = useMemo(() => {
    const set = new Set<string>([...(selectedStudent?.subjects ?? []), ...availableSubjects]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selectedStudent?.subjects, availableSubjects]);

  async function refreshHourBlocks() {
    const res = await fetch(
      `/api/v1/hour-blocks?tenantId=${tenantId}&accountId=${accountId}`,
      { cache: "no-store" },
    );

    if (!res.ok) return;

    const data = (await res.json()) as {
      items: HourBlockItem[];
    };
    setHourBlocks(data.items);
  }

  async function purchaseHours() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/hour-blocks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          accountId,
          purchasedHours: purchaseForm.purchasedHours,
          hourlyRateCents: dollarsToCents(purchaseForm.hourlyRate),
          missedExcusedFeeCents: dollarsToCents(purchaseForm.missedExcusedFee),
          missedUnexcusedFeeCents: dollarsToCents(purchaseForm.missedUnexcusedFee),
          notes: purchaseForm.notes || undefined,
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to purchase hour block");
      }

      await refreshHourBlocks();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function loadAvailabilityBoard() {
    if (!requestForm.studentId) return;

    setBusy(true);
    setBoardError(null);

    try {
      const res = await fetch("/api/v1/weekly-planning/availability-board", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          studentId: requestForm.studentId,
          weekStartDate: `${requestForm.weekStartDate}T00:00:00Z`,
          subject: requestForm.subject,
          modality: requestForm.modality,
          durationHours: requestForm.durationHours,
          startHour: requestForm.startHour,
          endHour: requestForm.endHour,
        }),
      });

      const data = (await res.json()) as AvailabilityBoard & { error?: string };

      if (!res.ok) {
        setBoardError(data.error ?? "Failed to load availability board");
        return;
      }

      setSelectedSlots({});
      setBoard(data);
    } finally {
      setBusy(false);
    }
  }

  function toggleSlot(day: BoardDay, slot: BoardSlot) {
    if (slot.status === "UNAVAILABLE" || slot.status === "CONFIRMED") return;
    if (slot.ownPendingRequestCount > 0) return;

    const key = `${day.date}-${slot.startMinute}`;

    setSelectedSlots((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = {
          date: day.date,
          weekday: day.weekday,
          startMinute: slot.startMinute,
          requestedTutorId: slot.availableTutors.length === 1 ? slot.availableTutors[0].tutorId : null,
          availableTutors: slot.availableTutors,
        };
      }
      return next;
    });
  }

  function setTutorForSelectedSlot(key: string, tutorId: string) {
    setSelectedSlots((prev) => {
      const current = prev[key];
      if (!current) return prev;

      return {
        ...prev,
        [key]: {
          ...current,
          requestedTutorId: tutorId || null,
        },
      };
    });
  }

  async function submitWeeklyRequest() {
    if (!requestForm.studentId) return;

    const slots = Object.values(selectedSlots);
    if (slots.length === 0) {
      setBoardError("Select one or more open slots first.");
      return;
    }

    const missingTutorChoice = slots.find(
      (slot) => slot.availableTutors.length > 1 && !slot.requestedTutorId,
    );

    if (missingTutorChoice) {
      setBoardError("Choose a tutor for each selected slot that has multiple tutors available.");
      return;
    }

    setBusy(true);
    setBoardError(null);

    try {
      const res = await fetch("/api/v1/weekly-planning/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          accountId,
          studentId: requestForm.studentId,
          weekStartDate: `${requestForm.weekStartDate}T00:00:00Z`,
          notes: requestForm.notes || undefined,
          slots: slots.map((slot) => ({
            weekday: slot.weekday,
            startMinute: slot.startMinute,
            durationHours: requestForm.durationHours,
            subject: requestForm.subject,
            modality: requestForm.modality,
            flexibility: "PREFERRED_HOUR",
            requestedTutorId: slot.requestedTutorId || undefined,
          })),
        }),
      });

      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        setBoardError(data.error ?? "Failed to submit weekly request");
        return;
      }

      setSelectedSlots({});
      await loadAvailabilityBoard();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const totalRemaining = hourBlocks
    .filter((b) => b.status === "ACTIVE")
    .reduce((sum, block) => sum + Math.max(0, block.purchasedHours - block.consumedHours), 0);

  const selectedCount = Object.keys(selectedSlots).length;
  const hasValidHourRange = requestForm.endHour > requestForm.startHour;
  const selectedSummary = Object.values(selectedSlots)
    .sort((a, b) => (a.weekday - b.weekday) || (a.startMinute - b.startMinute))
    .map((slot) => `${weekdayLabel(slot.weekday)} ${hourLabel(Math.floor(slot.startMinute / 60))}`)
    .join(", ");
  const selectedNeedTutorChoice = Object.values(selectedSlots).filter(
    (slot) => slot.availableTutors.length > 1 && !slot.requestedTutorId,
  ).length;

  function clearSelectedSlots() {
    setSelectedSlots({});
  }

  function selectAllOpenSlots() {
    if (!board) return;

    const next: Record<string, SelectedSlot> = {};
    for (const day of board.days) {
      for (const slot of day.slots) {
        if (slot.status === "UNAVAILABLE" || slot.status === "CONFIRMED") continue;
        if (slot.ownPendingRequestCount > 0) continue;
        const key = `${day.date}-${slot.startMinute}`;
        next[key] = {
          date: day.date,
          weekday: day.weekday,
          startMinute: slot.startMinute,
          requestedTutorId: slot.availableTutors.length === 1 ? slot.availableTutors[0].tutorId : null,
          availableTutors: slot.availableTutors,
        };
      }
    }

    setSelectedSlots(next);
  }

  return (
    <section className="space-y-4 rounded-lg border p-4 text-sm">
      <div className="font-medium">Prepaid hours + week-ahead request</div>

      <div className="rounded-md border p-3 space-y-2">
        <div className="font-medium">Hour bank</div>
        <div className="text-zinc-600">Remaining prepaid hours: {totalRemaining}</div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs">
            Purchased hours
            <input
              type="number"
              min={1}
              className="mt-1 w-full rounded border px-2 py-1"
              value={purchaseForm.purchasedHours}
              onChange={(e) =>
                setPurchaseForm((v) => ({ ...v, purchasedHours: Number(e.target.value) }))
              }
            />
          </label>
          <label className="text-xs">
            Hourly rate ($)
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={purchaseForm.hourlyRate}
              onChange={(e) => setPurchaseForm((v) => ({ ...v, hourlyRate: e.target.value }))}
            />
          </label>
          <label className="text-xs">
            Missed excused fee ($)
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={purchaseForm.missedExcusedFee}
              onChange={(e) =>
                setPurchaseForm((v) => ({ ...v, missedExcusedFee: e.target.value }))
              }
            />
          </label>
          <label className="text-xs">
            Missed unexcused fee ($)
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={purchaseForm.missedUnexcusedFee}
              onChange={(e) =>
                setPurchaseForm((v) => ({ ...v, missedUnexcusedFee: e.target.value }))
              }
            />
          </label>
        </div>

        <button
          type="button"
          className="rounded border px-3 py-1.5"
          disabled={busy}
          onClick={() => void purchaseHours()}
        >
          Purchase hour block
        </button>

        {hourBlocks.length > 0 && (
          <ul className="space-y-1 text-zinc-700">
            {hourBlocks.slice(0, 6).map((block) => (
              <li key={block.id}>
                {block.status} · {block.purchasedHours - block.consumedHours}/{block.purchasedHours}h
                remaining · {formatCents(block.hourlyRateCents)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border p-3 space-y-3">
        <div className="font-medium">Visual week-ahead planner</div>
        <p className="text-zinc-600">
          Start by loading a map, then click selectable cells to build your request. Only tutors who
          submitted their week-ahead plan are included. Amber means request(s) are pending admin review
          (not final). Blue means confirmed/booked (final). First request in queue gets priority.
        </p>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs">
            Student
            <select
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.studentId}
              onChange={(e) => {
                const studentId = e.target.value;
                const student = students.find((s) => s.id === studentId);
                setRequestForm((v) => ({
                  ...v,
                  studentId,
                  subject: student?.subjects[0] ?? v.subject,
                }));
              }}
            >
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Week start (Mon)
            <input
              type="date"
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.weekStartDate}
              onChange={(e) => setRequestForm((v) => ({ ...v, weekStartDate: e.target.value }))}
            />
          </label>
          <label className="text-xs">
            Subject
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              list="student-subjects"
              value={requestForm.subject}
              onChange={(e) => setRequestForm((v) => ({ ...v, subject: e.target.value }))}
            />
            <datalist id="student-subjects">
              {selectableSubjects.map((subject) => (
                <option key={subject} value={subject} />
              ))}
            </datalist>
          </label>
          <label className="text-xs">
            Modality
            <select
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.modality}
              onChange={(e) => setRequestForm((v) => ({ ...v, modality: e.target.value }))}
            >
              {MODALITIES.map((modality) => (
                <option key={modality} value={modality}>
                  {modality}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Duration (hours)
            <input
              type="number"
              min={1}
              max={4}
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.durationHours}
              onChange={(e) =>
                setRequestForm((v) => ({ ...v, durationHours: Number(e.target.value) }))
              }
            />
          </label>
          <label className="text-xs">
            Day starts at
            <input
              type="number"
              min={0}
              max={23}
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.startHour}
              onChange={(e) => setRequestForm((v) => ({ ...v, startHour: Number(e.target.value) }))}
            />
          </label>
          <label className="text-xs">
            Day ends at
            <input
              type="number"
              min={1}
              max={24}
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.endHour}
              onChange={(e) => setRequestForm((v) => ({ ...v, endHour: Number(e.target.value) }))}
            />
          </label>
          <label className="text-xs sm:col-span-2 lg:col-span-1">
            Notes
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.notes}
              onChange={(e) => setRequestForm((v) => ({ ...v, notes: e.target.value }))}
            />
          </label>
        </div>

        {!hasValidHourRange ? (
          <div className="text-xs text-red-600">Day end must be later than day start.</div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || !requestForm.studentId || !requestForm.subject || !hasValidHourRange}
            onClick={() => void loadAvailabilityBoard()}
          >
            {busy ? "Loading..." : "Load availability map"}
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || !board}
            onClick={selectAllOpenSlots}
          >
            Select all open
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || selectedCount === 0}
            onClick={clearSelectedSlots}
          >
            Clear selected
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || selectedCount === 0 || selectedNeedTutorChoice > 0}
            onClick={() => void submitWeeklyRequest()}
          >
            {busy ? "Submitting..." : `Submit selected slots (${selectedCount})`}
          </button>
        </div>

        {selectedCount > 0 ? (
          <div className="space-y-2">
            <div className="text-xs text-zinc-600">Selected: {selectedSummary}</div>
            {selectedNeedTutorChoice > 0 ? (
              <div className="text-xs text-amber-700">
                {selectedNeedTutorChoice} selected slot(s) need a tutor choice.
              </div>
            ) : null}
            <div className="space-y-2 rounded border p-2">
              <div className="text-xs font-medium">Tutor choice per selected slot</div>
              {Object.entries(selectedSlots)
                .sort((a, b) => {
                  const slotA = a[1];
                  const slotB = b[1];
                  return (slotA.weekday - slotB.weekday) || (slotA.startMinute - slotB.startMinute);
                })
                .map(([key, slot]) => {
                  const selectedTutor = slot.availableTutors.find(
                    (tutor) => tutor.tutorId === slot.requestedTutorId,
                  );

                  return (
                    <div key={key} className="rounded border p-2">
                      <div className="text-xs text-zinc-700">
                        {weekdayLabel(slot.weekday)} {hourLabel(Math.floor(slot.startMinute / 60))}
                      </div>
                      <select
                        className="mt-1 w-full rounded border px-2 py-1 text-xs"
                        value={slot.requestedTutorId ?? ""}
                        onChange={(e) => setTutorForSelectedSlot(key, e.target.value)}
                      >
                        <option value="">No preference</option>
                        {slot.availableTutors.map((tutor) => (
                          <option key={tutor.tutorId} value={tutor.tutorId}>
                            {tutor.tutorName}
                            {tutor.preferenceRank ? ` · preferred #${tutor.preferenceRank}` : ""}
                            {` · ${tutor.recentCompletedSessions} recent`}
                            {` · ${tutor.lifetimeCompletedSessions} completed`}
                            {` · ${tutor.noShowRatePct}% no-show`}
                          </option>
                        ))}
                      </select>

                      {selectedTutor ? (
                        <div className="mt-2 rounded border bg-zinc-50 p-2 text-xs text-zinc-700">
                          <div className="font-medium">{selectedTutor.tutorName}</div>
                          {selectedTutor.education ? <div>Education: {selectedTutor.education}</div> : null}
                          {selectedTutor.areaServed ? <div>Area served: {selectedTutor.areaServed}</div> : null}
                          <div>
                            Modality: {selectedTutor.offersOnline ? "online" : ""}
                            {selectedTutor.offersOnline && selectedTutor.offersInPerson ? " + " : ""}
                            {selectedTutor.offersInPerson ? "in-person" : ""}
                          </div>
                          {selectedTutor.bio ? <div className="mt-1">{selectedTutor.bio}</div> : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3 text-xs">
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-200 border" /> open (no pending request)</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-500 border" /> selected by you</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-200 border" /> pending admin review (still requestable)</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-sky-200 border" /> confirmed/booked (final)</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-zinc-200 border" /> unavailable</span>
        </div>

        {boardError ? <div className="text-xs text-red-600">{boardError}</div> : null}

        {board ? (
          <div className="text-xs text-zinc-600">
            Tutors eligible: {board.eligibleTutorCount} · submitted this week: {board.submittedTutorCount}
          </div>
        ) : null}

        {board && board.submittedTutorCount === 0 ? (
          <div className="text-xs text-amber-700">
            No tutors have submitted their week-ahead plan for this week yet. Try another week or check back after tutor submission.
          </div>
        ) : null}

        {board ? (
          <div className="overflow-x-auto rounded border">
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50">
                  <th className="border px-2 py-1 text-left">Hour</th>
                  {board.days.map((day) => (
                    <th key={day.date} className="border px-2 py-1 text-left">
                      {weekdayLabel(day.weekday)} {day.date.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: board.endHour - board.startHour }).map((_, index) => {
                  const hour = board.startHour + index;
                  const startMinute = hour * 60;

                  return (
                    <tr key={hour}>
                      <td className="border px-2 py-1 font-medium">{hourLabel(hour)}</td>
                      {board.days.map((day) => {
                        const slot = day.slots.find((s) => s.startMinute === startMinute);
                        if (!slot) return <td key={`${day.date}-${hour}`} className="border px-2 py-1" />;

                        const key = `${day.date}-${slot.startMinute}`;
                        const selected = Boolean(selectedSlots[key]);

                        const className = selected
                          ? "bg-emerald-500 text-white"
                          : slot.status === "CONFIRMED"
                            ? "bg-sky-200"
                            : slot.status === "REQUESTED"
                              ? "bg-amber-200"
                              : slot.status === "OPEN"
                                ? "bg-emerald-200"
                                : "bg-zinc-200 text-zinc-600";

                        return (
                          <td key={key} className="border p-1">
                            <button
                              type="button"
                              disabled={
                                (!selected &&
                                  (slot.status === "UNAVAILABLE" ||
                                    slot.status === "CONFIRMED" ||
                                    slot.ownPendingRequestCount > 0))
                              }
                              className={`w-full rounded px-1 py-1 text-left ${className}`}
                              onClick={() => toggleSlot(day, slot)}
                              title={
                                slot.status === "OPEN"
                                  ? `${slot.availableTutorCount} tutor(s): ${slot.availableTutors
                                      .slice(0, 3)
                                      .map((tutor) => tutor.tutorName)
                                      .join(", ")}`
                                  : slot.status === "REQUESTED"
                                    ? slot.ownPendingRequestCount > 0
                                      ? `You already have a pending request at this hour (queue #${slot.ownQueuePosition ?? "?"}).`
                                      : `${slot.pendingRequestCount} pending request(s). If you request now, your queue position is #${slot.nextQueuePosition}.`
                                    : slot.status === "CONFIRMED"
                                      ? `Confirmed: ${slot.confirmedStatus ?? "planned"}`
                                      : "Unavailable"
                              }
                            >
                              {slot.status === "OPEN"
                                ? `${slot.availableTutorCount} open`
                                : slot.status === "REQUESTED"
                                  ? slot.ownPendingRequestCount > 0
                                    ? `yours #${slot.ownQueuePosition ?? "?"}`
                                    : `${slot.pendingRequestCount} pending`
                                  : slot.status === "CONFIRMED"
                                    ? "confirmed"
                                    : "—"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs text-zinc-500">Load availability map to start selecting slots.</div>
        )}
      </div>
    </section>
  );
}
