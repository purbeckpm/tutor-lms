"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const MODALITIES = ["ONLINE", "IN_PERSON"] as const;

type Modality = (typeof MODALITIES)[number];

type CapabilityItem = {
  subject: string;
  modality: Modality;
  minGradeLevel: number | null;
  maxGradeLevel: number | null;
};

export default function TutorProfileManager({
  tenantId,
  tutorId,
  initial,
  initialCapabilities,
}: {
  tenantId: string;
  tutorId: string;
  initial: {
    firstName: string;
    lastName: string;
    timezone: string;
    education: string;
    photoUrl: string;
    bio: string;
    offersOnline: boolean;
    offersInPerson: boolean;
    areaServed: string;
  };
  initialCapabilities: CapabilityItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState(initial);
  const [capabilities, setCapabilities] = useState<CapabilityItem[]>(
    initialCapabilities.length > 0
      ? initialCapabilities
      : [{ subject: "Math", modality: "ONLINE", minGradeLevel: null, maxGradeLevel: null }],
  );

  function updateCapability(index: number, patch: Partial<CapabilityItem>) {
    setCapabilities((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function removeCapability(index: number) {
    setCapabilities((prev) => prev.filter((_, i) => i !== index));
  }

  function addCapability() {
    setCapabilities((prev) => [
      ...prev,
      { subject: "", modality: "ONLINE", minGradeLevel: null, maxGradeLevel: null },
    ]);
  }

  async function saveProfile() {
    setBusy(true);
    setError(null);

    try {
      const cleanedCaps = capabilities
        .map((row) => ({ ...row, subject: row.subject.trim() }))
        .filter((row) => row.subject.length > 0);

      if (cleanedCaps.length === 0) {
        setError("Add at least one subject/modality capability.");
        return;
      }

      if (!profile.offersOnline && !profile.offersInPerson) {
        setError("Tutor must offer online, in-person, or both.");
        return;
      }

      const profileRes = await fetch("/api/v1/tutors/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          tutorId,
          firstName: profile.firstName,
          lastName: profile.lastName,
          timezone: profile.timezone || null,
          education: profile.education || null,
          photoUrl: profile.photoUrl || null,
          bio: profile.bio || null,
          offersOnline: profile.offersOnline,
          offersInPerson: profile.offersInPerson,
          areaServed: profile.areaServed || null,
        }),
      });

      const profileData = (await profileRes.json()) as { error?: string };
      if (!profileRes.ok) {
        setError(profileData.error ?? "Failed to save profile");
        return;
      }

      const capsRes = await fetch("/api/v1/tutors/capabilities", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          tutorId,
          items: cleanedCaps,
        }),
      });

      const capsData = (await capsRes.json()) as { error?: string };
      if (!capsRes.ok) {
        setError(capsData.error ?? "Failed to save subjects/capabilities");
        return;
      }

      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-4 text-sm">
      <div className="font-medium">Tutor profile (parent-facing)</div>
      <p className="text-xs text-zinc-600">
        This profile helps parents choose the best tutor: name, education, bio, subjects, delivery mode,
        timezone, and in-person service area.
      </p>

      {error ? <div className="text-xs text-red-600">{error}</div> : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">
          First name
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={profile.firstName}
            onChange={(e) => setProfile((v) => ({ ...v, firstName: e.target.value }))}
          />
        </label>
        <label className="text-xs">
          Last name
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={profile.lastName}
            onChange={(e) => setProfile((v) => ({ ...v, lastName: e.target.value }))}
          />
        </label>
        <label className="text-xs">
          Timezone
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={profile.timezone}
            onChange={(e) => setProfile((v) => ({ ...v, timezone: e.target.value }))}
            placeholder="America/Los_Angeles"
          />
        </label>
        <label className="text-xs">
          Photo URL
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={profile.photoUrl}
            onChange={(e) => setProfile((v) => ({ ...v, photoUrl: e.target.value }))}
            placeholder="https://..."
          />
        </label>
      </div>

      <label className="text-xs block">
        Education
        <input
          className="mt-1 w-full rounded border px-2 py-1"
          value={profile.education}
          onChange={(e) => setProfile((v) => ({ ...v, education: e.target.value }))}
          placeholder="B.S. Math, UCLA"
        />
      </label>

      <label className="text-xs block">
        Brief bio
        <textarea
          className="mt-1 w-full rounded border px-2 py-1"
          rows={3}
          value={profile.bio}
          onChange={(e) => setProfile((v) => ({ ...v, bio: e.target.value }))}
          placeholder="Teaching style, approach, student fit..."
        />
      </label>

      <div className="rounded border p-2 space-y-2">
        <div className="text-xs font-medium">Where you teach</div>
        <label className="text-xs inline-flex items-center gap-2 mr-4">
          <input
            type="checkbox"
            checked={profile.offersOnline}
            onChange={(e) => setProfile((v) => ({ ...v, offersOnline: e.target.checked }))}
          />
          Online
        </label>
        <label className="text-xs inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={profile.offersInPerson}
            onChange={(e) => setProfile((v) => ({ ...v, offersInPerson: e.target.checked }))}
          />
          In-person
        </label>
        <label className="text-xs block">
          Area served (if in-person)
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={profile.areaServed}
            onChange={(e) => setProfile((v) => ({ ...v, areaServed: e.target.value }))}
            placeholder="San Jose, Sunnyvale, Cupertino"
          />
        </label>
      </div>

      <div className="rounded border p-2 space-y-2">
        <div className="text-xs font-medium">Subjects taught (drives parent subject options)</div>
        {capabilities.map((row, index) => (
          <div key={`${row.subject}-${row.modality}-${index}`} className="grid gap-2 sm:grid-cols-5">
            <label className="text-xs sm:col-span-2">
              Subject
              <input
                className="mt-1 w-full rounded border px-2 py-1"
                value={row.subject}
                onChange={(e) => updateCapability(index, { subject: e.target.value })}
              />
            </label>
            <label className="text-xs">
              Modality
              <select
                className="mt-1 w-full rounded border px-2 py-1"
                value={row.modality}
                onChange={(e) => updateCapability(index, { modality: e.target.value as Modality })}
              >
                {MODALITIES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Min grade
              <input
                type="number"
                min={1}
                max={13}
                className="mt-1 w-full rounded border px-2 py-1"
                value={row.minGradeLevel ?? ""}
                onChange={(e) =>
                  updateCapability(index, {
                    minGradeLevel: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </label>
            <div className="flex items-end gap-2">
              <label className="text-xs w-full">
                Max grade
                <input
                  type="number"
                  min={1}
                  max={13}
                  className="mt-1 w-full rounded border px-2 py-1"
                  value={row.maxGradeLevel ?? ""}
                  onChange={(e) =>
                    updateCapability(index, {
                      maxGradeLevel: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs"
                onClick={() => removeCapability(index)}
              >
                remove
              </button>
            </div>
          </div>
        ))}

        <button type="button" className="rounded border px-2 py-1 text-xs" onClick={addCapability}>
          Add subject
        </button>
      </div>

      <button
        type="button"
        className="rounded border px-3 py-1.5"
        disabled={busy}
        onClick={() => void saveProfile()}
      >
        {busy ? "Saving..." : "Save profile"}
      </button>
    </section>
  );
}
