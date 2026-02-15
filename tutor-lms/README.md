# Tutor LMS Platform

Business operations + tutoring delivery platform for a learning management company.

## What exists now

### Product artifacts
- `docs/PRD.md` — PRD v1
- `docs/schema.sql` — canonical relational schema (Postgres)

### App foundation
- Next.js app router API skeleton
- Prisma schema aligned to the relational model
- Initial endpoints for bootstrap, students, sessions, invoice generation, and tutor matching
- Demo role login + role-specific portal areas

## Core invariant (enforced)
All taught/billed work is in **whole hours only**.

- Session duration is integer hours
- Invoice line quantity is integer hours
- Session `startsAt` must be exactly on the hour (server + DB checks)

## Setup

1) Install deps
```bash
npm install
```

2) Ensure Postgres is running and `.env` has a valid URL
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/tutorlms?schema=public"
```

3) Run migration
```bash
npx prisma migrate dev --name init
```

4) Generate Prisma client
```bash
npx prisma generate
```

5) Start app
```bash
npm run dev
```

## API (initial)

### Bootstrap a tenant + starter records
`POST /api/v1/bootstrap`

Creates:
- tenant
- tenant tax config (California defaults)
- admin user (+ OWNER + ADMIN roles)
- account
- optional parent user (+ PARENT role + billing contact)
- optional tutor user (+ TUTOR role + tutor profile + capabilities)
- service + active agreement
- student + subject needs
- optional preferred tutor preference
- enrollment

### Students
- `GET /api/v1/students?tenantId=<uuid>&accountId=<optional-uuid>`
- `POST /api/v1/students`

### Sessions
- `GET /api/v1/sessions?tenantId=<uuid>&tutorId=<optional>&studentId=<optional>`
- `POST /api/v1/sessions`

### Tutor matching recommendations
- `POST /api/v1/matching/recommendations`

Inputs: tenantId + studentId + subject + modality.
Returns ranked tutors using:
- preferred tutor signal
- subject match
- modality match
- level fit (when configured)

### Invoices
- `GET /api/v1/invoices?tenantId=<uuid>&accountId=<optional>&status=<optional>`
- `POST /api/v1/invoices/generate`

Generation creates an ISSUED invoice from uninvoiced completed sessions for an account and links each line to session + agreement.
Now tax-aware via tenant tax config (CA-ready defaults).

### Payments
- `GET /api/v1/payments?tenantId=<uuid>&accountId=<optional>`
- `POST /api/v1/payments`

Supports explicit invoice allocations or automatic oldest-balance allocation.
Updates invoice balances/statuses in the same transaction.

### Scheduling availability and requests
- Weekly availability (tutor):
  - `GET /api/v1/scheduling/availability/weekly?tenantId=<uuid>&tutorId=<optional>`
  - `POST /api/v1/scheduling/availability/weekly`
  - `DELETE /api/v1/scheduling/availability/weekly`
- Availability exceptions (tutor):
  - `GET /api/v1/scheduling/availability/exceptions?tenantId=<uuid>&tutorId=<optional>&from=<optional>&to=<optional>`
  - `POST /api/v1/scheduling/availability/exceptions`
  - `DELETE /api/v1/scheduling/availability/exceptions`
- Tutor week-ahead preview (copy from weekly template):
  - `GET /api/v1/scheduling/weeks/preview?tenantId=<uuid>&tutorId=<uuid>&weekStart=<YYYY-MM-DD>`
- Parent/admin scheduling requests:
  - `GET /api/v1/scheduling/requests?tenantId=<uuid>&status=<optional>&studentId=<optional>`
  - `POST /api/v1/scheduling/requests`
  - `POST /api/v1/scheduling/requests/:id/review` (approve/reject/cancel)
- Slot search:
  - `POST /api/v1/scheduling/slot-candidates`

Review model is request-first (not instant-book): parent submits request, tutor/admin/owner confirms.
Matching uses subject + level + modality + preferred tutor weighting with conflict checks.

### Prepaid hour bank + weekly planning
- Hour blocks (prepaid packages):
  - `GET /api/v1/hour-blocks?tenantId=<uuid>&accountId=<optional>`
  - `POST /api/v1/hour-blocks`
- Hour block usage events (taught/missed/adjustments):
  - `POST /api/v1/hour-blocks/usage`
- Weekly planning requests (week-ahead demand entry):
  - `GET /api/v1/weekly-planning/requests?tenantId=<uuid>&accountId=<optional>&status=<optional>`
  - `POST /api/v1/weekly-planning/requests`
  - `POST /api/v1/weekly-planning/requests/:id/materialize` (fan out to scheduling request queue)
- Parent availability board (visual request helper):
  - `POST /api/v1/weekly-planning/availability-board`

Policy currently encoded:
- Excused missed hour (`MISSED_EXCUSED`) does **not** consume prepaid hours.
- Unexcused missed hour defaults to hour consumption + configurable fee per hour block.

### Owner scheduling timezone setting
- `GET /api/v1/settings/owner-timezone?tenantId=<uuid>`
- `PATCH /api/v1/settings/owner-timezone`

### Reporting
- `GET /api/v1/reports/overview?tenantId=<uuid>`

Returns tenant-level operational + billing summary metrics.

## Demo auth + portals
- Login page: `/login`
- One-click role personas: owner/admin/tutor/student/parent
- Role workspaces: `/portal/<role>`

## Next build targets
1. Replace demo-cookie auth with real credential-based auth + DB-backed RBAC
2. Refunds/credit memo workflow + payment reversal safety
3. Parent portal and tutor portal UX polish
4. Schedule management (phase 2)
