export const DEMO_ROLES = [
  "OWNER",
  "ADMIN",
  "TUTOR",
  "STUDENT",
  "PARENT",
] as const;

export type DemoRole = (typeof DEMO_ROLES)[number];

export function isDemoRole(value: string): value is DemoRole {
  return DEMO_ROLES.includes(value as DemoRole);
}

export const ROLE_HOME: Record<DemoRole, string> = {
  OWNER: "/portal/owner",
  ADMIN: "/portal/admin",
  TUTOR: "/portal/tutor",
  STUDENT: "/portal/student",
  PARENT: "/portal/parent",
};

export const ROLE_USE_CASES: Record<DemoRole, string[]> = {
  OWNER: [
    "Global revenue + margin overview",
    "Operational health across all accounts",
    "Strategic decisions and risk controls",
  ],
  ADMIN: [
    "Create accounts, students, and enrollments",
    "Generate invoices and reconcile payments",
    "Oversee tutor assignments and delivery",
  ],
  TUTOR: [
    "View assigned students",
    "Log session outcomes",
    "Track delivered hourly work",
  ],
  STUDENT: [
    "View upcoming/completed sessions",
    "Review progress notes",
    "Track learning goals",
  ],
  PARENT: [
    "View invoices and balances",
    "Review student progress snapshots",
    "Confirm delivered tutoring hours",
  ],
};
