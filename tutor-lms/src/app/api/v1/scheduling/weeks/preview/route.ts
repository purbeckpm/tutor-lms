import { NextResponse } from "next/server";

import { localDateKey, localWeekday } from "@/lib/scheduling";
import { prisma } from "@/lib/prisma";

function parseDateOnly(value: string | null) {
  if (!value) return null;
  const d = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function nextMonday() {
  const now = new Date();
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0));
  const day = utc.getUTCDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  return addDays(utc, daysUntilMonday);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId");
  const tutorId = url.searchParams.get("tutorId");
  const weekStartParam = url.searchParams.get("weekStart");

  if (!tenantId || !tutorId) {
    return NextResponse.json(
      { error: "tenantId and tutorId are required" },
      { status: 400 },
    );
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { timezone: true },
  });

  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const weekStart = parseDateOnly(weekStartParam) ?? nextMonday();
  const weekEnd = addDays(weekStart, 6);

  const [weekly, exceptions] = await Promise.all([
    prisma.tutorWeeklyAvailability.findMany({
      where: { tenantId, tutorId, isActive: true },
      orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
    }),
    prisma.tutorAvailabilityException.findMany({
      where: {
        tenantId,
        tutorId,
        isActive: true,
        exceptionDate: {
          gte: new Date(`${localDateKey(weekStart, tenant.timezone)}T00:00:00Z`),
          lte: new Date(`${localDateKey(weekEnd, tenant.timezone)}T23:59:59Z`),
        },
      },
      orderBy: [{ exceptionDate: "asc" }, { startMinute: "asc" }],
    }),
  ]);

  const days = Array.from({ length: 7 }).map((_, i) => {
    const date = addDays(weekStart, i);
    const dateKey = localDateKey(date, tenant.timezone);
    const weekday = localWeekday(date, tenant.timezone);

    const templateWindows = weekly.filter((window) => window.weekday === weekday);
    const dayExceptions = exceptions.filter(
      (exception) => localDateKey(exception.exceptionDate, tenant.timezone) === dateKey,
    );

    return {
      date: dateKey,
      weekday,
      templateWindows,
      exceptions: dayExceptions,
    };
  });

  return NextResponse.json({
    tenantId,
    tutorId,
    timezone: tenant.timezone,
    weekStart: days[0]?.date,
    weekEnd: days[6]?.date,
    days,
  });
}
