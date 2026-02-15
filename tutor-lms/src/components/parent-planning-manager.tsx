"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type StudentOption = {
  id: string;
  fullName: string;
};

type HourBlockItem = {
  id: string;
  purchasedHours: number;
  consumedHours: number;
  hourlyRateCents: number;
  status: string;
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

export default function ParentPlanningManager({
  tenantId,
  accountId,
  students,
  initialHourBlocks,
}: {
  tenantId: string;
  accountId: string;
  students: StudentOption[];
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

  const [requestForm, setRequestForm] = useState({
    studentId: students[0]?.id ?? "",
    weekStartDate: nextMonday(),
    weekday: 1,
    startHour: 16,
    durationHours: 1,
    subject: "Math",
    modality: "ONLINE",
    notes: "",
  });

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

  async function submitWeeklyRequest() {
    if (!requestForm.studentId) return;

    setBusy(true);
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
          slots: [
            {
              weekday: requestForm.weekday,
              startMinute: requestForm.startHour * 60,
              durationHours: requestForm.durationHours,
              subject: requestForm.subject,
              modality: requestForm.modality,
              flexibility: "PREFERRED_HOUR",
            },
          ],
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to submit weekly request");
      }

      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const totalRemaining = hourBlocks
    .filter((b) => b.status === "ACTIVE")
    .reduce((sum, block) => sum + Math.max(0, block.purchasedHours - block.consumedHours), 0);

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

      <div className="rounded-md border p-3 space-y-2">
        <div className="font-medium">Submit next-week request</div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs">
            Student
            <select
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.studentId}
              onChange={(e) => setRequestForm((v) => ({ ...v, studentId: e.target.value }))}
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
            Weekday
            <select
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.weekday}
              onChange={(e) => setRequestForm((v) => ({ ...v, weekday: Number(e.target.value) }))}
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
            Start hour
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
            Subject
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.subject}
              onChange={(e) => setRequestForm((v) => ({ ...v, subject: e.target.value }))}
            />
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
          <label className="text-xs sm:col-span-2 lg:col-span-4">
            Notes
            <input
              className="mt-1 w-full rounded border px-2 py-1"
              value={requestForm.notes}
              onChange={(e) => setRequestForm((v) => ({ ...v, notes: e.target.value }))}
            />
          </label>
        </div>

        <button
          type="button"
          className="rounded border px-3 py-1.5"
          disabled={busy || !requestForm.studentId}
          onClick={() => void submitWeeklyRequest()}
        >
          Submit week-ahead request
        </button>
      </div>
    </section>
  );
}
