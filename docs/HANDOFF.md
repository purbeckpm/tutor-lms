# Tutor LMS — HANDOFF

Last updated: 2026-02-15 (PST)

## 1) Current Product State (MVP+ hardening)

Implemented and validated:
- Tutor week-ahead scheduling with submission gating (`DRAFT`/`SUBMITTED`).
- Parent weekly availability board with slot-state UX and contested pending-slot behavior.
- Queue semantics with first-request priority enforcement at approval time.
- Admin weekly planning review/edit/materialize flow.
- Admin final session request review (approve/reject/cancel).
- Tutor profile + capabilities management; parent multi-tutor selection details.
- Timezone alignment fixes in board/materialization/approval checks.
- Route-level demo-role RBAC guards on critical scheduling/profile routes.
- Concurrency hardening in request review (atomic claim + conflict semantics).
- Audit events model + logging for key transitions + read API.
- Extended audit coverage for billing and tutor-assignment mutations:
  - invoice generation
  - payment recording/allocation
  - enrollment tutor assignment during approval.
- Added executable E2E QA scripts for scheduling correctness:
  - contested pending-slot visibility
  - first-request priority enforcement (`409` guard on newer approval)
  - timezone boundary alignment for weekly materialization (`preferredStartAt` local weekday/hour integrity)
  - multi-tutor selection availability assertions with ephemeral fixture tutor data.

## 2) Key Decisions (do not regress)

- Whole-hour policy only (starts on hour; integer duration hours).
- Parent board should only include tutors with submitted week plans.
- Availability edits must invalidate submitted week plans (back to `DRAFT`).
- Pending slots are still requestable until finalized.
- First request has approval priority for same hour/tutor lane.

## 3) Recent Commits (important)

- (latest) Add multi-tutor selection E2E QA script with temporary fixture data.
- `6bf7d7c` Add timezone materialization E2E QA script and update handoff.
- `b3006c5` Add executable queue-priority E2E QA script and handoff runbook entry.
- `d429bda` Expand audit logging to invoice generation, payments, and tutor assignment.
- `3912833` Update PRD with implemented scheduling, RBAC, reliability, and audit progress.
- `df9ced2` Add audit events and log scheduling/weekly-planning state transitions.
- `0101a02` Harden request review against concurrent resolution races.
- `6abe2b9` Add role-based API guards for scheduling and tutor profile flows.

## 4) Priority Next Tasks

1. Improve navigation and usability; focus particularly the Admin workflow.
2. Expand audit coverage further:
   - invoice/payment edits, reversals, void/refund paths
   - additional enrollment lifecycle transitions beyond tutor assignment
3. Expand E2E test pack further for:
   - materialize/approval race edges
   - cross-role auth/RBAC denial-path coverage
4. Add notification layer:
   - parent/tutor/admin state-change alerts.

## 5) Runbook (local)

From `tutor-lms/`:

```bash
npm run lint
npm run build
npx prisma migrate deploy
npm run qa:e2e:queue-priority      # requires app running on BASE_URL (default http://localhost:3000)
npm run qa:e2e:timezone-materialize
npm run qa:e2e:multitutor-selection
```

If Prisma generate fails on Windows with EPERM (locked `query_engine-windows.dll.node`):
1. Stop local Next dev/node processes using `tutor-lms`.
2. Re-run:
```bash
npx prisma generate
```

## 6) API Surface Added Recently

- `POST /api/v1/scheduling/weeks/submit`
- `GET /api/v1/scheduling/weeks/preview`
- `GET/PATCH /api/v1/tutors/profile`
- `PUT /api/v1/tutors/capabilities`
- `POST /api/v1/weekly-planning/availability-board`
- `GET/PATCH /api/v1/weekly-planning/requests/[id]`
- `POST /api/v1/weekly-planning/requests/[id]/materialize`
- `POST /api/v1/scheduling/requests/[id]/review`
- `GET /api/v1/audit/events`

## 7) How to use this file in new sessions

At session start, do this in order:
1. Read `docs/PRD.md` (business + roadmap).
2. Read `docs/HANDOFF.md` (current implementation truth).
3. Pick exactly one item from **Priority Next Tasks**.
4. Ship one scoped commit.
5. Update `HANDOFF.md` section(s) touched:
   - product state,
   - recent commits,
   - next tasks.

## 8) Low-token operating mode

Use short status format only:
- `status: working|blocked|done`
- `deliverable: <single target>`
- `result: <commit or blocker>`

Avoid pasting long logs unless command fails.
