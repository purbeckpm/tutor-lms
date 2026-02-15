# Tutor LMS Platform

Business operations + tutoring delivery platform for a learning management company.

## What exists now

### Product artifacts
- `docs/PRD.md` — PRD v1
- `docs/schema.sql` — canonical relational schema (Postgres)

### App foundation
- Next.js app router API skeleton
- Prisma schema aligned to the relational model
- Initial endpoints for bootstrap, students, sessions, and invoice generation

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
- admin user (+ ADMIN role)
- account
- optional parent user (+ PARENT role + billing contact)
- optional tutor user (+ TUTOR role + tutor profile)
- service + active agreement
- student + optional subjects
- enrollment

### Students
- `GET /api/v1/students?tenantId=<uuid>&accountId=<optional-uuid>`
- `POST /api/v1/students`

### Sessions
- `GET /api/v1/sessions?tenantId=<uuid>&tutorId=<optional>&studentId=<optional>`
- `POST /api/v1/sessions`

### Invoice generation from completed sessions
- `POST /api/v1/invoices/generate`

Creates an ISSUED invoice from uninvoiced completed sessions for an account and links each line to session + agreement.

## Next build targets
1. Auth/session middleware + role checks
2. Parent portal and tutor portal UIs
3. Payment posting endpoint + invoice balance rollups
4. Schedule management (phase 2)
