"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type WeeklyItem = {
  id: string;
  studentName: string;
  weekStartDate: string;
  status: string;
  totalRequestedHours: number;
  slotCount: number;
};

export default function AdminWeeklyPlanningQueue({
  tenantId,
  initialItems,
}: {
  tenantId: string;
  initialItems: WeeklyItem[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function materialize(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/v1/weekly-planning/requests/${id}/materialize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          updateStatus: "IN_REVIEW",
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to materialize request");
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-lg border p-4 text-sm">
      <div className="font-medium">Weekly planning queue</div>
      {initialItems.length === 0 ? (
        <div className="mt-2 text-zinc-500">No week-ahead requests submitted.</div>
      ) : (
        <ul className="mt-2 space-y-2 text-zinc-700">
          {initialItems.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 rounded border p-2">
              <span>
                {item.studentName} · week {new Date(item.weekStartDate).toLocaleDateString()} ·
                {` ${item.totalRequestedHours}h · ${item.slotCount} slots · ${item.status}`}
              </span>
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs"
                disabled={busyId === item.id}
                onClick={() => void materialize(item.id)}
              >
                materialize to scheduling queue
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
