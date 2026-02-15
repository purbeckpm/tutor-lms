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

### Invoice generation from completed sessions
- `POST /api/v1/invoices/generate`

Creates an ISSUED invoice from uninvoiced completed sessions for an account and links each line to session + agreement.
Now tax-aware via tenant tax config (CA-ready defaults).

## Demo auth + portals
- Login page: `/login`
- One-click role personas: owner/admin/tutor/student/parent
- Role workspaces: `/portal/<role>`

## Next build targets
1. Replace demo-cookie auth with real credential-based auth + DB-backed RBAC
2. Payment posting endpoint + invoice balance rollups/refunds
3. Parent portal and tutor portal UX polish
4. Schedule management (phase 2)
