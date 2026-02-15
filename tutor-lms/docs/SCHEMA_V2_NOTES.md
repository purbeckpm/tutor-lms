# Schema v2 Notes (Matching + Tax Readiness)

This iteration extends the v1 relational core with:

## 1) Tutor matching model

### New enum
- `SessionModality` = `ONLINE | IN_PERSON`

### New tables
- `tutor_capabilities`
  - Subject-level tutor capability records
  - Includes modality and optional min/max grade level
- `student_tutor_preferences`
  - Student-specific preferred tutors
  - Supports scoped preference by subject (`ANY` fallback)

### Existing table enhancements
- `student_subjects`
  - Added `target_level`
  - Added `preferred_modality`
  - Added `notes`
- `enrollments`
  - Added `modality`
- `tutoring_sessions`
  - Added `modality`

## 2) Tax-ready billing model (California defaults)

### New table
- `tenant_tax_configs`
  - One config per tenant
  - State code defaults to `CA`
  - Stores default sales tax bps and service/material taxability toggles

### Existing table enhancements
- `invoices`
  - Added `tax_rate_bps`
  - Added `tax_jurisdiction`
- `invoice_lines`
  - Added `is_taxable`

## 3) Role model update
- `RoleType` enum now includes `OWNER`.

## Migration
- Applied migration: `20260215093940_matching_tax_v2`

## Scheduling extension (request-first workflow)
- Added tutor weekly availability table (`tutor_weekly_availabilities`)
- Added tutor availability exceptions table (`tutor_availability_exceptions`)
- Added scheduling request queue (`session_requests`)
- Added request linkage from `tutoring_sessions.session_request_id`
- Added request lifecycle enums for source and status

Migration:
- `20260215100710_scheduling_requests_v1`

## API impact
- `/api/v1/bootstrap` now creates tenant tax config and supports tutor capabilities + student subject needs.
- `/api/v1/students` now supports subject-level target/modality and preferred tutors.
- `/api/v1/sessions` now enforces/uses enrollment modality.
- `/api/v1/invoices/generate` now computes tax using tenant config.
- New `/api/v1/matching/recommendations` endpoint returns ranked tutor matches.
- New scheduling APIs:
  - `/api/v1/scheduling/availability/weekly`
  - `/api/v1/scheduling/availability/exceptions`
  - `/api/v1/scheduling/requests`
  - `/api/v1/scheduling/requests/:id/review`
  - `/api/v1/scheduling/slot-candidates` (availability-aware)

## Scheduling + billing extension (prepaid hour bank + week-ahead demand)

### New enums
- `HourBlockStatus`
- `HourBlockUsageKind`
- `WeeklyPlanningRequestStatus`
- `WeeklyPlanningRequestSource`
- `WeeklyPlanningSlotFlexibility`

### New tables
- `hour_blocks`
  - Prepaid package purchases per account
  - Stores purchased/consumed hours and outcome fees
- `hour_block_usages`
  - Ledger of purchase/usage/missed/adjustment events
- `weekly_planning_requests`
  - Parent/admin week-ahead demand submission for a student
- `weekly_planning_request_slots`
  - Per-hour/slot demand rows linked to weekly planning requests

### Existing table enhancements
- `users`
  - Added optional `timezone` (owner settings)
- `session_requests`
  - Added optional one-to-one link to `weekly_planning_request_slots`

Migration:
- `20260215103830_weekly_planning_hour_blocks_v1`
- Manual constraints: `prisma/manual/20260215103830_constraints.sql`

### New APIs
- `/api/v1/hour-blocks`
- `/api/v1/hour-blocks/usage`
- `/api/v1/weekly-planning/requests`
- `/api/v1/weekly-planning/requests/:id/materialize`
- `/api/v1/settings/owner-timezone`
