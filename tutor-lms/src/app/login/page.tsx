import DemoLoginButtons from "@/components/demo-login-buttons";

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-zinc-50 px-6 py-12">
      <div className="mx-auto max-w-2xl rounded-xl border bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Demo Login</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Choose a persona to enter that role’s workspace.
        </p>
        <div className="mt-6">
          <DemoLoginButtons />
        </div>
      </div>
    </main>
  );
}
