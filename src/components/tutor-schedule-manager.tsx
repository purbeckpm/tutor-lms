"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

const SessionModality = {
  ONLINE: "ONLINE",
  IN_PERSON: "IN_PERSON",
} as const;

type SessionModality = (typeof SessionModality)[keyof typeof SessionModality];

type AvailabilityExceptionKind = "BLOCK" | "EXTRA";

type WeeklyWindow = {
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  modality: SessionModality;
  subject: string;
};

type ExceptionRow = {
  id: string;
  exceptionDate: string;
  kind: AvailabilityExceptionKind;
  startMinute: number | null;
  endMinute: number | null;
  notes: string | null;
};

type WeekPreviewDay = {
  date: string;
  weekday: number;
  templateWindows: WeeklyWindow[];
  exceptions: ExceptionRow[];
};

type WeekPlanStatus = "DRAFT" | "SUBMITTED";

function minuteLabel(minute: number | null) {
  if (minute === null) return "all day";
  const h = Math.floor(minute / 60)
    .toString()
    .padStart(2, "0");
  const m = (minute % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

function weekdayLabel(weekday: number) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday] ?? "?";
}

function nextMondayDateInput() {
  const now = new Date();
  const day = now.getDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() + daysUntilMonday);
  return monday.toISOString().slice(0, 10);
}

export default function TutorScheduleManager({
  tenantId,
  tutorId,
  initialWeekly,
  initialExceptions,
}: {
  tenantId: string;
  tutorId: string;
  initialWeekly: WeeklyWindow[];
  initialExceptions: ExceptionRow[];
}) {
  const router = useRouter();
  const [weekly, setWeekly] = useState(initialWeekly);
  const [exceptions, setExceptions] = useState(initialExceptions);
  const [weekStart, setWeekStart] = useState(nextMondayDateInput());
  const [preview, setPreview] = useState<WeekPreviewDay[]>([]);
  const [busy, setBusy] = useState(false);
  const [weekPlanStatus, setWeekPlanStatus] = useState<WeekPlanStatus>("DRAFT");
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const [weeklyForm, setWeeklyForm] = useState<{
    weekday: number;
    startHour: number;
    endHour: number;
    modality: SessionModality;
    subject: string;
  }>({
    weekday: 1,
    startHour: 9,
    endHour: 17,
    modality: SessionModality.ONLINE,
    subject: "ANY",
  });

  const [exceptionForm, setExceptionForm] = useState({
    date: "",
    fullDay: true,
    startHour: 9,
    endHour: 17,
    notes: "",
  });

  const weekLabel = useMemo(() => {
    if (!weekStart) return "";
    const d = new Date(`${weekStart}T12:00:00Z`);
    return d.toLocaleDateString();
  }, [weekStart]);

  const hasValidWeeklyRange = weeklyForm.endHour > weeklyForm.startHour;
  const hasValidExceptionRange = exceptionForm.fullDay || exceptionForm.endHour > exceptionForm.startHour;

  function markWeekPlanDraft() {
    setWeekPlanStatus("DRAFT");
    setSubmittedAt(null);
  }

  async function refreshWeekly() {
    const res = await fetch(
      `/api/v1/scheduling/availability/weekly?tenantId=${tenantId}&tutorId=${tutorId}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { items: WeeklyWindow[] };
      setWeekly(data.items);
    }
  }

  async function refreshExceptions() {
    const res = await fetch(
      `/api/v1/scheduling/availability/exceptions?tenantId=${tenantId}&tutorId=${tutorId}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { items: ExceptionRow[] };
      setExceptions(data.items);
    }
  }

  async function addWeeklyWindow() {
    if (!hasValidWeeklyRange) return;

    setBusy(true);
    try {
      const payload = {
        tenantId,
        tutorId,
        weekday: weeklyForm.weekday,
        startMinute: weeklyForm.startHour * 60,
        endMinute: weeklyForm.endHour * 60,
        modality: weeklyForm.modality,
        subject: weeklyForm.subject || "ANY",
      };

      const res = await fetch("/api/v1/scheduling/availability/weekly", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Failed to add weekly window");

      await refreshWeekly();
      markWeekPlanDraft();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function removeWeeklyWindow(id: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/scheduling/availability/weekly", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, tenantId }),
      });
      if (!res.ok) throw new Error("Failed to delete weekly window");

      await refreshWeekly();
      markWeekPlanDraft();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function addTimeOff() {
    if (!exceptionForm.date || !hasValidExceptionRange) return;

    setBusy(true);
    try {
      const payload = {
        tenantId,
        tutorId,
        exceptionDate: `${exceptionForm.date}T12:00:00Z`,
        kind: "BLOCK",
        ...(exceptionForm.fullDay
          ? {}
          : {
              startMinute: exceptionForm.startHour * 60,
              endMinute: exceptionForm.endHour * 60,
            }),
        notes: exceptionForm.notes || undefined,
      };

      const res = await fetch("/api/v1/scheduling/availability/exceptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Failed to add exception");

      await refreshExceptions();
      markWeekPlanDraft();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function removeException(id: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/scheduling/availability/exceptions", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, tenantId }),
      });

      if (!res.ok) throw new Error("Failed to delete exception");

      await refreshExceptions();
      markWeekPlanDraft();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function loadWeekPreview() {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/scheduling/weeks/preview?tenantId=${tenantId}&tutorId=${tutorId}&weekStart=${weekStart}`,
        { cache: "no-store" },
      );

      if (!res.ok) throw new Error("Failed to load week preview");

      const data = (await res.json()) as {
        days: WeekPreviewDay[];
        planStatus?: WeekPlanStatus;
        submittedAt?: string | null;
      };
      setPreview(data.days);
      setWeekPlanStatus(data.planStatus ?? "DRAFT");
      setSubmittedAt(data.submittedAt ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function submitWeekPlan() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/scheduling/weeks/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          tutorId,
          weekStart,
        }),
      });

      if (!res.ok) throw new Error("Failed to submit week plan");

      const data = (await res.json()) as { status: WeekPlanStatus; submittedAt: string | null };
      setWeekPlanStatus(data.status);
      setSubmittedAt(data.submittedAt ?? null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function markDayOff(date: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/scheduling/availability/exceptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          tutorId,
          exceptionDate: `${date}T12:00:00Z`,
          kind: "BLOCK",
          notes: "Full day off",
        }),
      });

      if (!res.ok) throw new Error("Failed to mark day off");

      await refreshExceptions();
      markWeekPlanDraft();
      await loadWeekPreview();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6 rounded-lg border p-4 text-sm">
      <div className="font-medium">Schedule setup (weekly + exceptions)</div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-md border p-3 space-y-2">
          <div className="font-medium">Add weekly availability window</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">
              Weekday
              <select
                className="mt-1 w-full rounded border px-2 py-1"
                value={weeklyForm.weekday}
                onChange={(e) =>
                  setWeeklyForm((v) => ({ ...v, weekday: Number(e.target.value) }))
                }
              >
                <option value={0}>Sun</option>
                <option value={1}>Mon</option>
                <option value={2}>Tue</option>
                <option value={3}>Wed</option>
                <option value={4}>Thu</option>
                <option value={5}>Fri</option>
                <option value={6}>Sat</option>
              </select>
            </label>
            <label className="text-xs">
              Subject
              <input
                className="mt-1 w-full rounded border px-2 py-1"
                value={weeklyForm.subject}
                onChange={(e) => setWeeklyForm((v) => ({ ...v, subject: e.target.value }))}
              />
            </label>
            <label className="text-xs">
              Start hour
              <input
                className="mt-1 w-full rounded border px-2 py-1"
                type="number"
                min={0}
                max={23}
                value={weeklyForm.startHour}
                onChange={(e) =>
                  setWeeklyForm((v) => ({ ...v, startHour: Number(e.target.value) }))
                }
              />
            </label>
            <label className="text-xs">
              End hour
              <input
                className="mt-1 w-full rounded border px-2 py-1"
                type="number"
                min={1}
                max={24}
                value={weeklyForm.endHour}
                onChange={(e) =>
                  setWeeklyForm((v) => ({ ...v, endHour: Number(e.target.value) }))
                }
              />
            </label>
            <label className="text-xs col-span-2">
              Modality
              <select
                className="mt-1 w-full rounded border px-2 py-1"
                value={weeklyForm.modality}
                onChange={(e) =>
                  setWeeklyForm((v) => ({
                    ...v,
                    modality: e.target.value as SessionModality,
                  }))
                }
              >
                <option value={SessionModality.ONLINE}>Online</option>
                <option value={SessionModality.IN_PERSON}>In-person</option>
              </select>
            </label>
          </div>
          {!hasValidWeeklyRange ? (
            <div className="text-xs text-red-600">End hour must be later than start hour.</div>
          ) : null}
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || !hasValidWeeklyRange}
            onClick={() => void addWeeklyWindow()}
          >
            Save weekly window
          </button>
        </div>

        <div className="rounded-md border p-3 space-y-2">
          <div className="font-medium">Submit time-off exception</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs col-span-2">
              Date
              <input
                type="date"
                className="mt-1 w-full rounded border px-2 py-1"
                value={exceptionForm.date}
                onChange={(e) => setExceptionForm((v) => ({ ...v, date: e.target.value }))}
              />
            </label>
            <label className="text-xs col-span-2 flex items-center gap-2 mt-1">
              <input
                type="checkbox"
                checked={exceptionForm.fullDay}
                onChange={(e) =>
                  setExceptionForm((v) => ({ ...v, fullDay: e.target.checked }))
                }
              />
              Full day off
            </label>
            {!exceptionForm.fullDay && (
              <>
                <label className="text-xs">
                  Start hour
                  <input
                    className="mt-1 w-full rounded border px-2 py-1"
                    type="number"
                    min={0}
                    max={23}
                    value={exceptionForm.startHour}
                    onChange={(e) =>
                      setExceptionForm((v) => ({ ...v, startHour: Number(e.target.value) }))
                    }
                  />
                </label>
                <label className="text-xs">
                  End hour
                  <input
                    className="mt-1 w-full rounded border px-2 py-1"
                    type="number"
                    min={1}
                    max={24}
                    value={exceptionForm.endHour}
                    onChange={(e) =>
                      setExceptionForm((v) => ({ ...v, endHour: Number(e.target.value) }))
                    }
                  />
                </label>
              </>
            )}
            <label className="text-xs col-span-2">
              Note
              <input
                className="mt-1 w-full rounded border px-2 py-1"
                value={exceptionForm.notes}
                onChange={(e) => setExceptionForm((v) => ({ ...v, notes: e.target.value }))}
              />
            </label>
          </div>
          {!hasValidExceptionRange ? (
            <div className="text-xs text-red-600">Exception end hour must be later than start hour.</div>
          ) : null}
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || !exceptionForm.date || !hasValidExceptionRange}
            onClick={() => void addTimeOff()}
          >
            Submit time-off
          </button>
        </div>
      </div>

      <div className="rounded-md border p-3">
        <div className="mb-2 font-medium">General weekly schedule</div>
        {weekly.length === 0 ? (
          <div className="text-zinc-500">No weekly windows yet.</div>
        ) : (
          <ul className="space-y-1">
            {weekly.map((window) => (
              <li key={window.id} className="flex items-center justify-between gap-2">
                <span>
                  {weekdayLabel(window.weekday)} · {minuteLabel(window.startMinute)}-{minuteLabel(window.endMinute)} ·
                  {` ${window.modality} · ${window.subject}`}
                </span>
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 text-xs"
                  disabled={busy}
                  onClick={() => void removeWeeklyWindow(window.id)}
                >
                  remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border p-3">
        <div className="mb-2 font-medium">Exceptions</div>
        {exceptions.length === 0 ? (
          <div className="text-zinc-500">No exceptions yet.</div>
        ) : (
          <ul className="space-y-1">
            {exceptions.map((exception) => (
              <li key={exception.id} className="flex items-center justify-between gap-2">
                <span>
                  {new Date(exception.exceptionDate).toLocaleDateString()} · {exception.kind} ·
                  {` ${minuteLabel(exception.startMinute)}-${minuteLabel(exception.endMinute)}`}
                  {exception.notes ? ` · ${exception.notes}` : ""}
                </span>
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 text-xs"
                  disabled={busy}
                  onClick={() => void removeException(exception.id)}
                >
                  remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border p-3">
        <div className="mb-2 font-medium">Week-ahead planner (copy from general schedule)</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs">
            Week start
            <input
              type="date"
              className="mt-1 rounded border px-2 py-1"
              value={weekStart}
              onChange={(e) => {
                setWeekStart(e.target.value);
                setPreview([]);
                setWeekPlanStatus("DRAFT");
                setSubmittedAt(null);
              }}
            />
          </label>
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy}
            onClick={() => void loadWeekPreview()}
          >
            {busy ? "Loading..." : "Load from template"}
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5"
            disabled={busy || preview.length === 0 || weekPlanStatus === "SUBMITTED"}
            onClick={() => void submitWeekPlan()}
          >
            {weekPlanStatus === "SUBMITTED" ? "Submitted" : "Submit week plan"}
          </button>
          <span className="text-xs text-zinc-500">{weekLabel ? `Starting ${weekLabel}` : ""}</span>
        </div>

        <div className="text-xs text-zinc-600 mt-2">
          Week status: {weekPlanStatus === "SUBMITTED" ? "Submitted" : "Draft (not submitted)"}
          {submittedAt ? ` · ${new Date(submittedAt).toLocaleString()}` : ""}
        </div>

        {preview.length > 0 && (
          <ul className="mt-3 space-y-2">
            {preview.map((day) => (
              <li key={day.date} className="rounded border p-2">
                <div className="flex items-center justify-between">
                  <div className="font-medium">{weekdayLabel(day.weekday)} {day.date}</div>
                  <button
                    type="button"
                    className="rounded border px-2 py-0.5 text-xs"
                    disabled={busy}
                    onClick={() => void markDayOff(day.date)}
                  >
                    mark full day off
                  </button>
                </div>
                <div className="mt-1 text-xs text-zinc-600">
                  Template windows: {day.templateWindows.length} · Exceptions: {day.exceptions.length}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
