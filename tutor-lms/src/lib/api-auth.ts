import { NextResponse } from "next/server";

import type { DemoRole } from "@/lib/auth";
import { isDemoRole } from "@/lib/auth";

function parseCookieHeader(header: string | null) {
  if (!header) return new Map<string, string>();

  const map = new Map<string, string>();
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (!rawKey) continue;
    map.set(rawKey, decodeURIComponent(rest.join("=")));
  }
  return map;
}

export function getDemoRoleFromRequest(req: Request): DemoRole | null {
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const role = cookies.get("demo_role");
  if (!role || !isDemoRole(role)) return null;
  return role;
}

export function requireDemoRole(req: Request, allowed: DemoRole[]) {
  const role = getDemoRoleFromRequest(req);
  if (!role) {
    return {
      role: null,
      denied: NextResponse.json({ error: "Not authenticated" }, { status: 401 }),
    };
  }

  if (!allowed.includes(role)) {
    return {
      role,
      denied: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { role, denied: null };
}
