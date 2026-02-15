import { NextResponse } from "next/server";
import { z } from "zod";

import { isDemoRole, ROLE_HOME } from "@/lib/auth";

const schema = z.object({
  role: z.string(),
});

export async function POST(req: Request) {
  const body = schema.parse(await req.json());

  if (!isDemoRole(body.role)) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true, redirectTo: ROLE_HOME[body.role] });
  res.cookies.set("demo_role", body.role, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
