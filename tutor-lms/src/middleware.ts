import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { isDemoRole, ROLE_HOME } from "@/lib/auth";

const ROLE_SEGMENT: Record<string, keyof typeof ROLE_HOME> = {
  owner: "OWNER",
  admin: "ADMIN",
  tutor: "TUTOR",
  student: "STUDENT",
  parent: "PARENT",
};

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!pathname.startsWith("/portal")) return NextResponse.next();

  const role = req.cookies.get("demo_role")?.value;
  if (!role || !isDemoRole(role)) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const parts = pathname.split("/").filter(Boolean);
  const segment = parts[1];
  if (!segment) return NextResponse.next();

  const requiredRole = ROLE_SEGMENT[segment];
  if (!requiredRole) return NextResponse.next();

  if (role !== requiredRole) {
    return NextResponse.redirect(new URL(ROLE_HOME[role], req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/portal/:path*"],
};
