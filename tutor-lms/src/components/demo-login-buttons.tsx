"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import type { DemoRole } from "@/lib/auth";

const roles: { role: DemoRole; label: string }[] = [
  { role: "OWNER", label: "Owner (god)" },
  { role: "ADMIN", label: "Admin" },
  { role: "TUTOR", label: "Tutor" },
  { role: "STUDENT", label: "Student" },
  { role: "PARENT", label: "Parent" },
];

export default function DemoLoginButtons() {
  const router = useRouter();
  const [loadingRole, setLoadingRole] = useState<DemoRole | null>(null);

  async function loginAs(role: DemoRole) {
    setLoadingRole(role);
    try {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role }),
      });

      const data = (await res.json()) as { redirectTo?: string; error?: string };
      if (!res.ok || !data.redirectTo) {
        throw new Error(data.error ?? "Login failed");
      }

      router.push(data.redirectTo);
      router.refresh();
    } finally {
      setLoadingRole(null);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {roles.map(({ role, label }) => (
        <button
          key={role}
          type="button"
          onClick={() => void loginAs(role)}
          className="rounded-lg border bg-white px-4 py-3 text-left text-sm font-medium hover:bg-zinc-100 disabled:opacity-60"
          disabled={loadingRole !== null}
        >
          {loadingRole === role ? `Signing in as ${label}...` : `Continue as ${label}`}
        </button>
      ))}
    </div>
  );
}
