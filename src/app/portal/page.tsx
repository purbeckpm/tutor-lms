import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isDemoRole, ROLE_HOME } from "@/lib/auth";

export default async function PortalHome() {
  const cookieStore = await cookies();
  const role = cookieStore.get("demo_role")?.value;

  if (!role || !isDemoRole(role)) {
    redirect("/login");
  }

  redirect(ROLE_HOME[role]);
}
