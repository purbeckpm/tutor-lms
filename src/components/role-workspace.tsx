import { ROLE_USE_CASES, type DemoRole } from "@/lib/auth";

export default function RoleWorkspace({ role }: { role: DemoRole }) {
  return (
    <section className="rounded-xl border bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold">{role} Workspace</h1>
      <p className="mt-2 text-sm text-zinc-600">Primary use cases for this role:</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
        {ROLE_USE_CASES[role].map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
