import { NextResponse } from "next/server";

export async function POST() {
  const res = NextResponse.json({ ok: true, redirectTo: "/login" });
  res.cookies.set("demo_role", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 0,
  });
  return res;
}
