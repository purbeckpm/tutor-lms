import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import LogoutButton from "@/components/logout-button";
import { isDemoRole } from "@/lib/auth";

export default async function PortalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const role = cookieStore.get("demo_role")?.value;

  if (!role || !isDemoRole(role)) {
    redirect("/login");
  }

  return (
    <main className="min-h-screen bg-zinc-50 px-6 py-8 text-zinc-900">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex items-center justify-between rounded-xl border bg-white p-4 shadow-sm">
          <div>
            <div className="text-xs uppercase tracking-wide text-zinc-500">Logged in as</div>
            <div className="text-lg font-semibold">{role}</div>
          </div>
          <LogoutButton />
        </header>
        {children}
      </div>
    </main>
  );
}
