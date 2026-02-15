"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function OwnerTimezoneSettings({
  tenantId,
  userId,
  initialTimezone,
}: {
  tenantId: string;
  userId: string;
  initialTimezone: string;
}) {
  const router = useRouter();
  const [timezone, setTimezone] = useState(initialTimezone);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/settings/owner-timezone", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          userId,
          timezone,
        }),
      });

      if (!res.ok) {
        const error = (await res.json()) as { error?: string };
        throw new Error(error.error ?? "Failed to update timezone");
      }

      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border p-4 text-sm">
      <div className="font-medium">Owner scheduling timezone</div>
      <p className="mt-1 text-zinc-500">
        Used for week-ahead submission cutoff interpretation.
      </p>
      <div className="mt-2 flex items-end gap-2">
        <label className="text-xs">
          IANA timezone
          <input
            className="mt-1 w-72 rounded border px-2 py-1"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="America/Los_Angeles"
          />
        </label>
        <button
          type="button"
          className="rounded border px-3 py-1.5"
          disabled={busy || !timezone}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
    </section>
  );
}
