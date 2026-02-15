# Tutor LMS Business Platform — PRD v1

## 1) Product Goal
Build an operating system for a tutoring company that covers:
- account growth (lead/opportunity management)
- service sales
- delivery tracking (taught sessions)
- hourly billing and payment collection
- role-based portals (parent, tutor, admin)

## 2) Core Business Rule
All instructional work is sold, taught, and billed in **whole-hour increments**.
- No 30-minute sessions
- No fractional invoice hours
- Session start times are on the hour (e.g., 3:00 PM, not 3:30 PM)

## 3) Users / Roles
- **Admin**: full control across CRM, operations, billing, user management
- **Sales**: lead/opportunity/account workflow
- **Tutor**: view assigned students, log sessions, add notes
- **Parent**: view students, invoices, payment status, session history

## 4) Scope

### Phase 1 (MVP)
1. **Identity & Access**
   - secure auth
   - role-based access (parent/tutor/admin + optional sales)

2. **CRM + Accounts**
   - leads, opportunities, account conversion
   - account records and contacts

3. **Services + Agreements**
   - service catalog with hourly rates
   - agreement per account/student context

4. **Students + Tutor Assignment**
   - student records
   - guardian links
   - tutor assignment/enrollments

5. **Session Logging (Hourly)**
   - record delivered sessions in whole hours
   - session status: planned/completed/canceled/no-show

6. **Invoicing + Payments**
   - invoices composed from session lines and manual lines
   - balance tracking, partial payments, allocation

7. **Parent/Tutor/Admin Portals**
   - parent: invoices + student/session visibility
   - tutor: assigned students + session submission
   - admin: all management/reporting views

### Phase 2
- calendar and schedule management
- reminders/notifications
- tutor availability and conflict checks
- automated recurring invoice runs

## 5) Key Workflows
1. Lead created -> qualified -> opportunity won
2. Opportunity -> account + agreement
3. Student enrolled + tutor assigned
4. Tutor logs completed session (hourly)
5. Admin generates invoice from uninvoiced sessions
6. Parent pays invoice (partial/full)

## 6) Success Criteria (MVP)
- Admin can complete full lifecycle from lead to paid invoice
- Parents can log in and see current balance + invoice history
- Tutors can log completed sessions in whole hours only
- Every billed session traceable to student, tutor, agreement, and invoice line

## 7) Data / Audit Requirements
- immutable links between delivered work and billed work
- created_by and timestamps on financial/operational records
- soft deactivation via status (not hard deletion for financial records)

## 8) Compliance/Security Baseline
- hashed passwords
- least-privilege role enforcement
- audit trail for billing changes
- FERPA/COPPA-aware handling if minors are involved

## 9) Architecture Direction
- relational primary store (PostgreSQL)
- strict foreign keys
- explicit status enums
- integer cents for money (no floating point)
- integer hours for all instructional billing quantities

## 10) Confirmed Product Decisions (2026-02-15)
- Platform is multi-tenant for one-or-many independently managed tutoring companies.
- Tutor matching priorities: subject, level, modality; preferred tutors are a preference signal.
- Tax modeling is required (California-oriented defaults in MVP).
- MVP-first build strategy; full business depth iterates over time.
- Student experience is read-only in MVP.
- Scheduling workflow is request-first (parent submits; tutor/admin/owner confirms).
- Tutor scheduling supply model is weekly fixed availability with date-based exceptions.
- Parent scheduling demand is week-ahead planning (request submitted by prior-week cutoff for admin scheduling).
- Billing model includes prepaid hour blocks (e.g., 80h at agreed rate) consumed as sessions are delivered/scheduled outcomes posted.
- Missed-excused hours do not consume prepaid hours.
- Owner timezone setting is required for interpreting scheduling cutoff policy.

## 11) Build Progress Snapshot (implemented, 2026-02-15)

### Scheduling + Planning (implemented)
- Tutor week-ahead planning UX implemented (copy-forward from recurring availability + day-off/time-off exceptions).
- Tutor week-plan submission workflow implemented:
  - `DRAFT` -> `SUBMITTED` state for tutor week plans.
  - Parent-facing availability board only includes tutors with submitted week plans for that week.
  - Any tutor availability mutation auto-reverts submitted week plan back to `DRAFT`.
- Parent availability board implemented with explicit slot states and batch submission flow.
- Parent can request contested pending slots (non-finalized slots remain requestable).
- Queue semantics implemented and surfaced in UI:
  - pending request counts/position context
  - explicit "first request gets priority" enforcement at approval time.
- Admin weekly planning queue implemented:
  - request detail review/edit
  - slot-level edits
  - materialize to session requests
  - lane/ordering cues for operational clarity.
- Admin final session request review UI implemented (approve/reject/cancel).

### Tutor Selection + Profile Quality (implemented)
- Parent multi-tutor selection added per requested slot.
- Parent sees tutor-level comparison metadata in planner (preference and workload stats).
- Tutor profile builder implemented and parent-facing:
  - education, photo URL, bio, timezone, modality flags (online/in-person), area served.
- Tutor capabilities API + management UI implemented.
- Parent subject options now include active tutor capabilities (supply-driven subject picker).

### Timezone + Consistency Hardening (implemented)
- Fixed timezone alignment issues across:
  - weekly availability board calculations
  - weekly planning materialization to session requests
  - scheduling availability validation.
- Standardized whole-hour constraints in review/approval paths.

### Auth, RBAC, and API Guardrails (implemented)
- Added shared API auth guard utility (`src/lib/api-auth.ts`).
- Enforced route-level role checks across critical scheduling/weekly-planning/tutor-profile APIs.
- Added role-specific rule constraints in submission/review flows.

### Reliability + Concurrency Hardening (implemented)
- Session request review path hardened for concurrent reviewers:
  - atomic status-claim semantics
  - conflict responses when request already resolved
  - idempotent reuse behavior to avoid duplicate session creation.

### Auditability (implemented)
- Added `audit_events` data model and migration.
- Added reusable audit writer helper (`src/lib/audit.ts`).
- Transition logging added for critical operations:
  - session request approve/reject/cancel
  - weekly planning request edits
  - weekly planning materialization events.
- Added admin/owner audit read endpoint:
  - `GET /api/v1/audit/events`.

## 12) Immediate Next Hardening Priorities
1. Expand audit coverage to billing mutations and enrollment/tutor-assignment changes.
2. Add E2E tests for contested queues, first-request priority, timezone boundaries, and multi-tutor flows.
3. Add notification layer (parent/tutor/admin) for state transitions.
4. Continue tenant/account scope verification consistency (403 vs 404 policy and leak resistance).
