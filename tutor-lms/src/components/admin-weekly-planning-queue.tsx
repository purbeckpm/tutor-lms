"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type SlotItem = {
  id: string;
  weekday: number;
  startMinute: number | null;
  durationHours: number;
  subject: string;
  modality: "ONLINE" | "IN_PERSON";
  requestedTutorId: string | null;
};

type WeeklyItem = {
  id: string;
  studentName: string;
  weekStartDate: string;
  status: string;
  totalRequestedHours: number;
  slotCount: number;
  notes?: string | null;
  slots: SlotItem[];
};

type TutorOption = {
  id: string;
  name: string;
};

function weekdayLabel(weekday: number) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday] ?? "?";
}

function minuteLabel(minute: number | null) {
  if (minute === null) return "Flexible";
  const h = Math.floor(minute / 60);
  const suffix = h >= 12 ? "PM" : "AM";
  const display = ((h + 11) % 12) + 1;
  return `${display}${suffix}`;
}

export default function AdminWeeklyPlanningQueue({
  tenantId,
  initialItems,
  tutorOptions,
}: {
  tenantId: string;
  initialItems: WeeklyItem[];
  tutorOptions: TutorOption[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { notes: string; slots: SlotItem[] }>>(() =>
    Object.fromEntries(
      initialItems.map((item) => [
        item.id,
        {
          notes: item.notes ?? "",
          slots: item.slots,
        },
      ]),
    ),
  );

  async function saveEdits(id: string) {
    const draft = drafts[id];
    if (!draft) return;

    setBusyId(id);
    try {
      const res = await fetch(`/api/v1/weekly-planning/requests/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          notes: draft.notes || null,
          slots: draft.slots.map((slot) => ({
            id: slot.id,
            weekday: slot.weekday,
            startMinute: slot.startMinute,
            durationHours: slot.durationHours,
            subject: slot.subject,
            modality: slot.modality,
            requestedTutorId: slot.requestedTutorId,
          })),
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to save edits");
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function finalize(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/v1/weekly-planning/requests/${id}/materialize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          updateStatus: "SCHEDULED",
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to finalize request");
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  function patchSlot(itemId: string, slotId: string, patch: Partial<SlotItem>) {
    setDrafts((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        slots: prev[itemId].slots.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot)),
      },
    }));
  }

  function removeSlot(itemId: string, slotId: string) {
    setDrafts((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        slots: prev[itemId].slots.filter((slot) => slot.id !== slotId),
      },
    }));
  }

  return (
    <section className="rounded-lg border p-4 text-sm">
      <div className="font-medium">Weekly planning queue</div>
      {initialItems.length === 0 ? (
        <div className="mt-2 text-zinc-500">No week-ahead requests submitted.</div>
      ) : (
        <ul className="mt-2 space-y-2 text-zinc-700">
          {initialItems.map((item) => {
            const open = openId === item.id;
            const draft = drafts[item.id];
            const draftHours = (draft?.slots ?? []).reduce((sum, slot) => sum + slot.durationHours, 0);

            return (
              <li key={item.id} className="rounded border p-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    {item.studentName} · week {new Date(item.weekStartDate).toLocaleDateString()} ·
                    {` ${draftHours || item.totalRequestedHours}h · ${(draft?.slots.length ?? item.slotCount)} slots · ${item.status}`}
                  </span>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      disabled={busyId === item.id}
                      onClick={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
                    >
                      {open ? "hide" : "review/edit"}
                    </button>
                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      disabled={busyId === item.id || (draft?.slots.length ?? item.slotCount) === 0}
                      onClick={() => void finalize(item.id)}
                    >
                      {busyId === item.id ? "Finalizing..." : "finalize"}
                    </button>
                  </div>
                </div>

                {open && draft ? (
                  <div className="mt-3 space-y-2 rounded border p-2">
                    <div className="text-xs text-zinc-500">
                      Adjust slots/tutors as needed, save edits, then finalize to create scheduling requests.
                    </div>
                    <label className="text-xs block">
                      Admin notes
                      <input
                        className="mt-1 w-full rounded border px-2 py-1"
                        value={draft.notes}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...prev[item.id], notes: e.target.value },
                          }))
                        }
                      />
                    </label>

                    {draft.slots.map((slot) => (
                      <div key={slot.id} className="grid gap-2 rounded border p-2 sm:grid-cols-6">
                        <label className="text-xs">
                          Day
                          <select
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.weekday}
                            onChange={(e) => patchSlot(item.id, slot.id, { weekday: Number(e.target.value) })}
                          >
                            {Array.from({ length: 7 }).map((_, weekday) => (
                              <option key={weekday} value={weekday}>
                                {weekdayLabel(weekday)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs">
                          Start hour
                          <select
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.startMinute ?? 16 * 60}
                            onChange={(e) =>
                              patchSlot(item.id, slot.id, { startMinute: Number(e.target.value) })
                            }
                          >
                            {Array.from({ length: 24 }).map((_, h) => (
                              <option key={h} value={h * 60}>
                                {minuteLabel(h * 60)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs">
                          Duration
                          <input
                            type="number"
                            min={1}
                            max={4}
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.durationHours}
                            onChange={(e) =>
                              patchSlot(item.id, slot.id, { durationHours: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="text-xs">
                          Subject
                          <input
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.subject}
                            onChange={(e) => patchSlot(item.id, slot.id, { subject: e.target.value })}
                          />
                        </label>
                        <label className="text-xs">
                          Modality
                          <select
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.modality}
                            onChange={(e) =>
                              patchSlot(item.id, slot.id, {
                                modality: e.target.value as SlotItem["modality"],
                              })
                            }
                          >
                            <option value="ONLINE">ONLINE</option>
                            <option value="IN_PERSON">IN_PERSON</option>
                          </select>
                        </label>
                        <label className="text-xs">
                          Tutor
                          <select
                            className="mt-1 w-full rounded border px-2 py-1"
                            value={slot.requestedTutorId ?? ""}
                            onChange={(e) =>
                              patchSlot(item.id, slot.id, {
                                requestedTutorId: e.target.value || null,
                              })
                            }
                          >
                            <option value="">Any</option>
                            {tutorOptions.map((tutor) => (
                              <option key={tutor.id} value={tutor.id}>
                                {tutor.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="sm:col-span-6 justify-self-start rounded border px-2 py-0.5 text-xs"
                          onClick={() => removeSlot(item.id, slot.id)}
                        >
                          remove slot
                        </button>
                      </div>
                    ))}

                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      disabled={busyId === item.id || draft.slots.length === 0}
                      onClick={() => void saveEdits(item.id)}
                    >
                      save edits
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
