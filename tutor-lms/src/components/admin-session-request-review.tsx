"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type PendingRequestItem = {
  id: string;
  accountName: string;
  studentName: string;
  subject: string;
  modality: "ONLINE" | "IN_PERSON";
  durationHours: number;
  preferredStartAt: string | null;
  requestedTutorId: string | null;
  requestedTutorName: string | null;
  status: string;
  createdAt: string;
};

type TutorOption = {
  id: string;
  name: string;
};

function toDateTimeLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function slotLabel(iso: string | null) {
  if (!iso) return "Flexible start";
  return new Date(iso).toLocaleString();
}

function requestQueueKey(item: PendingRequestItem) {
  return `${item.subject}|${item.modality}|${item.preferredStartAt ?? "FLEX"}|${item.requestedTutorId ?? "ANY"}`;
}

export default function AdminSessionRequestReview({
  tenantId,
  items,
  tutorOptions,
}: {
  tenantId: string;
  items: PendingRequestItem[];
  tutorOptions: TutorOption[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<string, { tutorId: string; startsAtLocal: string; decisionNotes: string }>
  >(() =>
    Object.fromEntries(
      items.map((item) => [
        item.id,
        {
          tutorId: item.requestedTutorId ?? "",
          startsAtLocal: toDateTimeLocalInput(item.preferredStartAt),
          decisionNotes: "",
        },
      ]),
    ),
  );

  const queuePositionById = useMemo(() => {
    const byId = new Map<string, number>();
    const groups = new Map<string, PendingRequestItem[]>();

    for (const item of items) {
      const key = requestQueueKey(item);
      const existing = groups.get(key) ?? [];
      existing.push(item);
      groups.set(key, existing);
    }

    for (const [, group] of groups) {
      group
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .forEach((row, index) => byId.set(row.id, index + 1));
    }

    return byId;
  }, [items]);

  async function approve(id: string) {
    const draft = drafts[id];
    if (!draft?.tutorId || !draft?.startsAtLocal) {
      setError("Choose tutor + start time before approving.");
      return;
    }

    const startsAt = new Date(draft.startsAtLocal);
    if (startsAt.getMinutes() !== 0 || startsAt.getSeconds() !== 0) {
      setError("Start time must be exactly on the hour.");
      return;
    }

    setBusyId(id);
    setError(null);

    try {
      const res = await fetch(`/api/v1/scheduling/requests/${id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          action: "APPROVE",
          tutorId: draft.tutorId,
          startsAt: startsAt.toISOString(),
          decisionNotes: draft.decisionNotes || undefined,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to approve request");
        return;
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function reject(id: string) {
    const draft = drafts[id];

    setBusyId(id);
    setError(null);

    try {
      const res = await fetch(`/api/v1/scheduling/requests/${id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          action: "REJECT",
          decisionNotes: draft?.decisionNotes || undefined,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to reject request");
        return;
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-lg border p-4 text-sm">
      <div className="font-medium">Pending session requests (final approval)</div>
      <p className="mt-1 text-xs text-zinc-600">
        Queue is first-in-first-reviewed per hour/tutor lane. Approve the oldest request first.
      </p>

      {error ? <div className="mt-2 text-xs text-red-600">{error}</div> : null}

      {items.length === 0 ? (
        <div className="mt-2 text-zinc-500">No pending session requests.</div>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((item) => {
            const draft = drafts[item.id];
            const queuePosition = queuePositionById.get(item.id) ?? 1;
            const blockedByQueue = queuePosition > 1;

            return (
              <li key={item.id} className="rounded border p-2">
                <div className="text-zinc-700">
                  {item.accountName} · {item.studentName} · {item.subject} · {item.modality} · {item.durationHours}h
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  Slot: {slotLabel(item.preferredStartAt)}
                  {item.requestedTutorName ? ` · requested ${item.requestedTutorName}` : ""}
                  {` · queue #${queuePosition}`}
                  {blockedByQueue ? " (wait for older request)" : " (next in line)"}
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <label className="text-xs">
                    Tutor
                    <select
                      className="mt-1 w-full rounded border px-2 py-1"
                      value={draft?.tutorId ?? ""}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: { ...prev[item.id], tutorId: e.target.value },
                        }))
                      }
                    >
                      <option value="">Select tutor</option>
                      {tutorOptions.map((tutor) => (
                        <option key={tutor.id} value={tutor.id}>
                          {tutor.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs">
                    Start time
                    <input
                      type="datetime-local"
                      className="mt-1 w-full rounded border px-2 py-1"
                      value={draft?.startsAtLocal ?? ""}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: { ...prev[item.id], startsAtLocal: e.target.value },
                        }))
                      }
                    />
                  </label>

                  <label className="text-xs">
                    Notes
                    <input
                      className="mt-1 w-full rounded border px-2 py-1"
                      value={draft?.decisionNotes ?? ""}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: { ...prev[item.id], decisionNotes: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-xs"
                    disabled={busyId === item.id || blockedByQueue}
                    onClick={() => void approve(item.id)}
                  >
                    {busyId === item.id ? "Working..." : "Approve + book"}
                  </button>
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-xs"
                    disabled={busyId === item.id}
                    onClick={() => void reject(item.id)}
                  >
                    Reject
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
